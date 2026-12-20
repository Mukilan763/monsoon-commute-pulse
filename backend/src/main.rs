mod models;
mod pins;
mod risk;
mod weather;

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, Query, State,
    },
    http::{HeaderValue, Method, StatusCode},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use futures_util::{future::join_all, SinkExt, StreamExt};
use moka::future::Cache;
use reqwest::Client;
use serde::Deserialize;
use serde_json::json;
use std::{net::SocketAddr, sync::Arc, time::Duration};
use tokio::sync::broadcast;
use tower_http::{
    compression::CompressionLayer,
    cors::{Any, CorsLayer},
    trace::TraceLayer,
};
use tracing::{error, info, warn};
use uuid::Uuid;

use crate::models::{
    CreatePinRequest, MetroSummary, PinBroadcastMessage, WaterloggingPin, WeatherResponse,
};

#[derive(Clone)]
struct AppState {
    http_client: Client,
    weather_api_key: Option<String>,
    weather_cache: Cache<String, WeatherResponse>,
    pins_cache: Cache<Uuid, WaterloggingPin>,
    pin_tx: broadcast::Sender<PinBroadcastMessage>,
}

#[derive(Debug, Deserialize)]
struct WeatherQuery {
    q: Option<String>,
}

#[derive(Debug, Deserialize)]
struct SearchQuery {
    q: Option<String>,
}

#[derive(Debug, Deserialize)]
struct PinsQuery {
    city: Option<String>,
    lat: Option<f64>,
    lng: Option<f64>,
}

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    tracing_subscriber::fmt()
        .with_env_filter(
            std::env::var("RUST_LOG")
                .unwrap_or_else(|_| "monsoon_commute_pulse_backend=info,tower_http=info".into()),
        )
        .init();

    let weather_api_key = std::env::var("WEATHER_API_KEY")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    if weather_api_key.is_some() {
        info!("WEATHER_API_KEY loaded; live WeatherAPI.com integration enabled");
    } else {
        warn!("WEATHER_API_KEY missing; running in graceful mock-data fallback mode");
    }

    let weather_cache = Cache::builder()
        .time_to_live(Duration::from_secs(10 * 60))
        .max_capacity(500)
        .build();

    let pins_cache = pins::create_pins_cache();
    info!("Initialized dynamic weather-aware waterlogging pin cache");

    let (pin_tx, _) = broadcast::channel::<PinBroadcastMessage>(256);

    let http_client = Client::builder()
        .timeout(Duration::from_secs(10))
        .pool_max_idle_per_host(8)
        .build()
        .expect("failed to build reqwest client");

    let state = Arc::new(AppState {
        http_client,
        weather_api_key,
        weather_cache,
        pins_cache,
        pin_tx,
    });

    let cors = match std::env::var("FRONTEND_ORIGIN") {
        Ok(origin) if !origin.trim().is_empty() && origin.trim() != "*" => {
            if let Ok(header_val) = origin.trim().parse::<HeaderValue>() {
                CorsLayer::new()
                    .allow_origin(header_val)
                    .allow_methods([Method::GET, Method::POST, Method::OPTIONS])
                    .allow_headers(Any)
            } else {
                CorsLayer::permissive()
            }
        }
        _ => CorsLayer::permissive(),
    };

    let app = Router::new()
        .route("/", get(root_handler))
        .route("/api/health", get(health_handler))
        .route("/api/weather", get(weather_handler))
        .route("/api/metros", get(metros_handler))
        .route("/api/search", get(search_handler))
        .route("/api/pins", get(get_pins_handler).post(create_pin_handler))
        .route("/api/pins/:id/confirm", post(confirm_pin_handler))
        .route("/api/pins/:id/resolve", post(resolve_pin_handler))
        .route("/ws/pins", get(ws_pins_handler))
        .layer(CompressionLayer::new())
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let host = std::env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);
    let addr: SocketAddr = format!("{host}:{port}")
        .parse()
        .expect("valid bind address");

    info!("Monsoon & Commute Pulse backend listening on http://{}", addr);
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("failed to bind TCP listener");

    axum::serve(listener, app)
        .await
        .expect("axum server error");
}

async fn root_handler() -> impl IntoResponse {
    Json(json!({
        "service": "Monsoon & Commute Pulse API",
        "status": "ok",
        "frontend": "http://localhost:3000",
        "endpoints": [
            "/api/health",
            "/api/weather?q=Chennai",
            "/api/search?q=Mumbai",
            "/api/pins?city=Chennai",
            "/ws/pins"
        ]
    }))
}

async fn health_handler() -> impl IntoResponse {
    Json(json!({ "status": "ok" }))
}

async fn weather_handler(
    State(state): State<Arc<AppState>>,
    Query(params): Query<WeatherQuery>,
) -> impl IntoResponse {
    let city = params
        .q
        .unwrap_or_else(|| "Chennai".to_string())
        .trim()
        .to_string();
    let city = if city.is_empty() {
        "Chennai".to_string()
    } else {
        city
    };

    let cache_key = city.to_lowercase();
    if let Some(cached) = state.weather_cache.get(&cache_key).await {
        return (StatusCode::OK, Json(json!(cached))).into_response();
    }

    match weather::fetch_weather(
        &state.http_client,
        state.weather_api_key.as_deref(),
        &city,
    )
    .await
    {
        Ok(data) => {
            state.weather_cache.insert(cache_key, data.clone()).await;
            (StatusCode::OK, Json(json!(data))).into_response()
        }
        Err(err) => {
            error!(city = %city, error = %err, "Failed to fetch weather");
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": err })),
            )
                .into_response()
        }
    }
}

async fn metros_handler(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    const METROS: [&str; 6] = [
        "Chennai",
        "Mumbai",
        "Bengaluru",
        "Delhi",
        "Hyderabad",
        "Kolkata",
    ];

    state.pins_cache.run_pending_tasks().await;
    if state.pins_cache.entry_count() == 0 {
        pins::seed_demo_pins(&state.pins_cache).await;
    }

    let tasks = METROS.iter().map(|&city| {
        let st = Arc::clone(&state);
        async move {
            let cache_key = city.to_lowercase();
            let weather_opt = if let Some(cached) = st.weather_cache.get(&cache_key).await {
                Some(cached)
            } else {
                match weather::fetch_weather(
                    &st.http_client,
                    st.weather_api_key.as_deref(),
                    city,
                )
                .await
                {
                    Ok(data) => {
                        st.weather_cache.insert(cache_key, data.clone()).await;
                        Some(data)
                    }
                    Err(err) => {
                        warn!(city = %city, error = %err, "Failed metro summary fetch");
                        None
                    }
                }
            };

            let precip_mm = weather_opt.as_ref().map(|w| w.current.precip_mm).unwrap_or(0.0);
            pins::seed_city_for_weather_with_coords(&st.pins_cache, city, precip_mm, None).await;
            let active_pins = pins::list_pins_for_city(&st.pins_cache, city).len();
            weather_opt.map(|w| MetroSummary {
                city: city.to_string(),
                temp_c: w.current.temp_c,
                precip_mm: w.current.precip_mm,
                two_wheeler_risk: w.commute_risk.two_wheeler_risk,
                cab_surge_likelihood: w.commute_risk.cab_surge_likelihood,
                overall_verdict: w.commute_risk.overall_verdict,
                active_pins,
                is_mock: w.is_mock,
            })
        }
    });

    let summaries: Vec<MetroSummary> = join_all(tasks).await.into_iter().flatten().collect();
    Json(summaries)
}

async fn search_handler(
    State(state): State<Arc<AppState>>,
    Query(params): Query<SearchQuery>,
) -> impl IntoResponse {
    let query = params.q.unwrap_or_default().trim().to_string();
    if query.len() < 2 {
        return (StatusCode::OK, Json(json!([]))).into_response();
    }

    match weather::search_cities(
        &state.http_client,
        state.weather_api_key.as_deref(),
        &query,
    )
    .await
    {
        Ok(results) => (StatusCode::OK, Json(json!(results))).into_response(),
        Err(err) => {
            error!(query = %query, error = %err, "City search failed");
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": err })),
            )
                .into_response()
        }
    }
}

async fn get_pins_handler(
    State(state): State<Arc<AppState>>,
    Query(params): Query<PinsQuery>,
) -> impl IntoResponse {
    state.pins_cache.run_pending_tasks().await;
    let city = params.city.unwrap_or_default();
    if !city.trim().is_empty() && pins::list_pins_for_city(&state.pins_cache, &city).is_empty() {
        let precip_mm = if let Some(cached) = state.weather_cache.get(&city.trim().to_lowercase()).await {
            cached.current.precip_mm
        } else {
            0.0
        };
        let coords = match (params.lat, params.lng) {
            (Some(lat), Some(lng)) => Some((lat, lng)),
            _ => None,
        };
        pins::seed_city_for_weather_with_coords(&state.pins_cache, &city, precip_mm, coords).await;
    }
    let pins = pins::list_pins_for_city(&state.pins_cache, &city);
    Json(pins)
}

async fn create_pin_handler(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<CreatePinRequest>,
) -> impl IntoResponse {
    if payload.city.trim().is_empty()
        || !(-90.0..=90.0).contains(&payload.lat)
        || !(-180.0..=180.0).contains(&payload.lng)
    {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Invalid city or coordinates" })),
        )
            .into_response();
    }

    let pin = pins::create_pin(&state.pins_cache, payload).await;
    let msg = PinBroadcastMessage {
        event: "pin_created",
        pin: pin.clone(),
    };
    let _ = state.pin_tx.send(msg);

    (StatusCode::CREATED, Json(json!(pin))).into_response()
}

async fn confirm_pin_handler(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> impl IntoResponse {
    match pins::confirm_pin(&state.pins_cache, id).await {
        Some(pin) => {
            let msg = PinBroadcastMessage {
                event: "pin_updated",
                pin: pin.clone(),
            };
            let _ = state.pin_tx.send(msg);
            (StatusCode::OK, Json(json!(pin))).into_response()
        }
        None => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Pin not found or expired" })),
        )
            .into_response(),
    }
}

async fn resolve_pin_handler(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> impl IntoResponse {
    match pins::resolve_pin(&state.pins_cache, id).await {
        Some(pin) => {
            let msg = PinBroadcastMessage {
                event: "pin_updated",
                pin: pin.clone(),
            };
            let _ = state.pin_tx.send(msg);
            (StatusCode::OK, Json(json!(pin))).into_response()
        }
        None => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Pin not found or expired" })),
        )
            .into_response(),
    }
}

async fn ws_pins_handler(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_ws_pins(socket, state))
}

async fn handle_ws_pins(socket: WebSocket, state: Arc<AppState>) {
    let (mut sender, mut receiver) = socket.split();
    let mut rx = state.pin_tx.subscribe();

    let send_task = tokio::spawn(async move {
        while let Ok(msg) = rx.recv().await {
            match serde_json::to_string(&msg) {
                Ok(text) => {
                    if sender.send(Message::Text(text)).await.is_err() {
                        break;
                    }
                }
                Err(err) => {
                    error!("Failed to serialize pin broadcast: {}", err);
                }
            }
        }
    });

    let recv_task = tokio::spawn(async move {
        while let Some(Ok(msg)) = receiver.next().await {
            if matches!(msg, Message::Close(_)) {
                break;
            }
        }
    });

    tokio::select! {
        _ = send_task => {},
        _ = recv_task => {},
    }
}
