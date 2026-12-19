use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Geographic metadata for the active Indian city.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocationInfo {
    pub name: String,
    pub region: String,
    pub country: String,
    pub lat: f64,
    pub lon: f64,
    pub localtime: String,
}

/// Weather condition summary from WeatherAPI.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WeatherCondition {
    pub text: String,
    pub icon: String,
    pub code: i32,
}

/// Air Quality Index subset relevant to urban commuters.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AqiInfo {
    pub us_epa_index: Option<i32>,
    pub pm2_5: Option<f64>,
    pub pm10: Option<f64>,
}

/// Current weather conditions for the selected city.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CurrentWeather {
    pub temp_c: f64,
    pub feelslike_c: f64,
    pub condition: WeatherCondition,
    pub wind_kph: f64,
    pub wind_dir: String,
    pub humidity: i32,
    pub precip_mm: f64,
    pub vis_km: f64,
    pub aqi: Option<AqiInfo>,
}

/// Risk level for two-wheeler commuters.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum TwoWheelerRisk {
    Low,
    Moderate,
    High,
    Severe,
}

/// Compact risk snapshot for a specific forecast hour.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HourlyRiskPreview {
    pub two_wheeler_risk: TwoWheelerRisk,
    pub two_wheeler_advice: String,
    pub cab_surge_likelihood: u8,
    pub cab_surge_label: String,
    pub overall_verdict: String,
}

/// Essential hourly forecast entry for the next 12–24 hours.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HourlyForecast {
    pub time: String,
    pub time_epoch: i64,
    pub temp_c: f64,
    pub feelslike_c: f64,
    pub condition: WeatherCondition,
    pub precip_mm: f64,
    pub chance_of_rain: u8,
    pub wind_kph: f64,
    pub wind_dir: String,
    pub vis_km: f64,
    pub humidity: i32,
    pub risk_preview: HourlyRiskPreview,
}

/// Active severe weather / IMD alert.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WeatherAlert {
    pub headline: String,
    pub severity: String,
    pub event: String,
    pub areas: String,
    pub effective: String,
    pub expires: String,
    pub desc: String,
}

/// Optimal 2-hour commute window within the next 12 hours.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriestWindow {
    pub start_index: usize,
    pub end_index: usize,
    pub start_time: String,
    pub end_time: String,
    pub avg_precip_mm: f64,
    pub avg_wind_kph: f64,
    pub summary: String,
}

/// Computed Rust commute risk index and driest window recommendation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommuteRisk {
    pub two_wheeler_risk: TwoWheelerRisk,
    pub two_wheeler_advice: String,
    pub cab_surge_likelihood: u8,
    pub cab_surge_label: String,
    pub overall_verdict: String,
    pub is_rush_hour: bool,
    pub ist_time: String,
    pub driest_window: DriestWindow,
}

/// Lean weather payload returned by `GET /api/weather`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WeatherResponse {
    pub location: LocationInfo,
    pub current: CurrentWeather,
    pub hourly: Vec<HourlyForecast>,
    pub alerts: Vec<WeatherAlert>,
    pub commute_risk: CommuteRisk,
    pub is_mock: bool,
}

/// Compact summary for the All-India Metro Pulse comparison strip.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MetroSummary {
    pub city: String,
    pub temp_c: f64,
    pub precip_mm: f64,
    pub two_wheeler_risk: TwoWheelerRisk,
    pub cab_surge_likelihood: u8,
    pub overall_verdict: String,
    pub active_pins: usize,
    pub is_mock: bool,
}

/// City autocomplete item returned by `GET /api/search`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CitySearchResult {
    pub id: Option<i64>,
    pub name: String,
    pub region: String,
    pub country: String,
    pub lat: f64,
    pub lon: f64,
    pub url: Option<String>,
}

/// Crowdsourced road waterlogging severity.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PinSeverity {
    AnkleDeep,
    TrafficStalled,
    Clear,
}

/// Crowdsourced waterlogging report stored in Moka cache (2-hour TTL).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WaterloggingPin {
    pub id: Uuid,
    pub lat: f64,
    pub lng: f64,
    pub city: String,
    pub severity: PinSeverity,
    pub note: Option<String>,
    #[serde(default)]
    pub confirmations: u32,
    pub created_at: String,
}

/// Request body for `POST /api/pins`.
#[derive(Debug, Clone, Deserialize)]
pub struct CreatePinRequest {
    pub lat: f64,
    pub lng: f64,
    pub city: String,
    pub severity: PinSeverity,
    pub note: Option<String>,
}

/// WebSocket message broadcast on `GET /ws/pins`.
#[derive(Debug, Clone, Serialize)]
pub struct PinBroadcastMessage {
    pub event: &'static str,
    pub pin: WaterloggingPin,
}
