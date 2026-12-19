use chrono::{FixedOffset, Timelike, Utc};
use reqwest::Client;
use serde::Deserialize;
use tracing::{info, warn};

use crate::models::{
    AqiInfo, CitySearchResult, CurrentWeather, HourlyForecast, LocationInfo, WeatherAlert,
    WeatherCondition, WeatherResponse,
};
use crate::risk::{compute_commute_risk, evaluate_risk, is_rush_hour_minutes};

#[derive(Debug, Deserialize)]
struct WaForecastResponse {
    location: WaLocation,
    current: WaCurrent,
    forecast: WaForecast,
    alerts: Option<WaAlerts>,
}

#[derive(Debug, Deserialize)]
struct WaLocation {
    name: String,
    region: String,
    country: String,
    lat: f64,
    lon: f64,
    localtime: String,
    localtime_epoch: Option<i64>,
}

#[derive(Debug, Deserialize)]
struct WaCurrent {
    temp_c: f64,
    feelslike_c: f64,
    condition: WaCondition,
    wind_kph: f64,
    wind_dir: String,
    humidity: i32,
    precip_mm: f64,
    vis_km: f64,
    air_quality: Option<WaAirQuality>,
}

#[derive(Debug, Deserialize)]
struct WaCondition {
    text: String,
    icon: String,
    code: i32,
}

#[derive(Debug, Deserialize)]
struct WaAirQuality {
    #[serde(rename = "us-epa-index")]
    us_epa_index: Option<i32>,
    pm2_5: Option<f64>,
    pm10: Option<f64>,
}

#[derive(Debug, Deserialize)]
struct WaForecast {
    forecastday: Vec<WaForecastDay>,
}

#[derive(Debug, Deserialize)]
struct WaForecastDay {
    hour: Vec<WaHour>,
}

#[derive(Debug, Deserialize)]
struct WaHour {
    time: String,
    time_epoch: i64,
    temp_c: f64,
    feelslike_c: f64,
    condition: WaCondition,
    precip_mm: f64,
    chance_of_rain: Option<u8>,
    wind_kph: f64,
    wind_dir: String,
    vis_km: f64,
    humidity: i32,
}

#[derive(Debug, Deserialize)]
struct WaAlerts {
    alert: Vec<WaAlertItem>,
}

#[derive(Debug, Deserialize)]
struct WaAlertItem {
    headline: Option<String>,
    severity: Option<String>,
    event: Option<String>,
    areas: Option<String>,
    effective: Option<String>,
    expires: Option<String>,
    desc: Option<String>,
}

/// Ensures ambiguous city names (like "Delhi" or "Hyderabad") resolve to India on WeatherAPI.
pub fn resolve_india_query(city: &str) -> String {
    let trimmed = city.trim();
    match trimmed.to_lowercase().as_str() {
        "" => "Chennai, India".to_string(),
        "delhi" | "new delhi" | "delhi ncr" => "New Delhi, India".to_string(),
        "chennai" => "Chennai, India".to_string(),
        "mumbai" => "Mumbai, India".to_string(),
        "bengaluru" | "bangalore" => "Bengaluru, India".to_string(),
        "hyderabad" => "Hyderabad, India".to_string(),
        "kolkata" => "Kolkata, India".to_string(),
        _ if trimmed.contains(',') => trimmed.to_string(),
        _ => format!("{trimmed}, India"),
    }
}

/// Fetches live weather from WeatherAPI.com or returns realistic mock data if no API key is configured.
pub async fn fetch_weather(
    client: &Client,
    api_key: Option<&str>,
    city: &str,
) -> Result<WeatherResponse, String> {
    let key = match api_key {
        Some(k) if !k.trim().is_empty() => k.trim(),
        _ => {
            info!(city = %city, "WEATHER_API_KEY not set; serving mock monsoon data");
            return Ok(build_mock_weather(city));
        }
    };

    let resolved_query = resolve_india_query(city);
    let url = "https://api.weatherapi.com/v1/forecast.json";
    let resp = client
        .get(url)
        .query(&[
            ("key", key),
            ("q", resolved_query.as_str()),
            ("days", "2"),
            ("aqi", "yes"),
            ("alerts", "yes"),
        ])
        .send()
        .await
        .map_err(|e| format!("WeatherAPI request failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        warn!(status = %status, city = %city, "WeatherAPI returned non-200: {}", body);
        return Err(format!("WeatherAPI error ({status}): {body}"));
    }

    let raw: WaForecastResponse = resp
        .json()
        .await
        .map_err(|e| format!("Failed to parse WeatherAPI response: {e}"))?;

    Ok(transform_weather_response(raw))
}

/// Searches Indian cities via WeatherAPI autocomplete or mock directory if no API key is set.
pub async fn search_cities(
    client: &Client,
    api_key: Option<&str>,
    query: &str,
) -> Result<Vec<CitySearchResult>, String> {
    let key = match api_key {
        Some(k) if !k.trim().is_empty() => k.trim(),
        _ => {
            return Ok(mock_city_search(query));
        }
    };

    let url = "https://api.weatherapi.com/v1/search.json";
    let resp = client
        .get(url)
        .query(&[("key", key), ("q", query)])
        .send()
        .await
        .map_err(|e| format!("WeatherAPI search failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        return Err(format!("WeatherAPI search error ({status})"));
    }

    let results: Vec<CitySearchResult> = resp
        .json()
        .await
        .map_err(|e| format!("Failed to parse WeatherAPI search response: {e}"))?;

    // Restrict search results to Indian cities only
    let indian: Vec<CitySearchResult> = results
        .into_iter()
        .filter(|item| item.country.eq_ignore_ascii_case("India"))
        .collect();
    Ok(indian)
}

fn normalize_icon(icon: &str) -> String {
    if icon.starts_with("//") {
        format!("https:{icon}")
    } else {
        icon.to_string()
    }
}

fn transform_weather_response(raw: WaForecastResponse) -> WeatherResponse {
    let now_epoch = raw
        .location
        .localtime_epoch
        .unwrap_or_else(|| Utc::now().timestamp())
        - 1800; // include current hour

    let mut all_hours: Vec<WaHour> = raw
        .forecast
        .forecastday
        .into_iter()
        .flat_map(|d| d.hour)
        .filter(|h| h.time_epoch >= now_epoch)
        .take(18)
        .collect();

    if all_hours.is_empty() {
        all_hours = Vec::new();
    }

    let hourly: Vec<HourlyForecast> = all_hours
        .iter()
        .enumerate()
        .map(|(idx, h)| {
            let mins = parse_hour_minutes(&h.time);
            let rush = is_rush_hour_minutes(mins);
            let next_chance = all_hours
                .get(idx + 1)
                .map(|n| n.chance_of_rain.unwrap_or(0).max(h.chance_of_rain.unwrap_or(0)))
                .unwrap_or_else(|| h.chance_of_rain.unwrap_or(0));

            let risk_preview =
                evaluate_risk(h.precip_mm, h.wind_kph, h.vis_km, next_chance, rush);

            HourlyForecast {
                time: h.time.clone(),
                time_epoch: h.time_epoch,
                temp_c: h.temp_c,
                feelslike_c: h.feelslike_c,
                condition: WeatherCondition {
                    text: h.condition.text.clone(),
                    icon: normalize_icon(&h.condition.icon),
                    code: h.condition.code,
                },
                precip_mm: h.precip_mm,
                chance_of_rain: h.chance_of_rain.unwrap_or(0),
                wind_kph: h.wind_kph,
                wind_dir: h.wind_dir.clone(),
                vis_km: h.vis_km,
                humidity: h.humidity,
                risk_preview,
            }
        })
        .collect();

    let commute_risk = compute_commute_risk(
        raw.current.precip_mm,
        raw.current.wind_kph,
        raw.current.vis_km,
        &hourly,
    );

    let alerts = raw
        .alerts
        .map(|a| {
            a.alert
                .into_iter()
                .map(|item| WeatherAlert {
                    headline: item.headline.unwrap_or_else(|| "Weather Advisory".into()),
                    severity: item.severity.unwrap_or_else(|| "Moderate".into()),
                    event: item.event.unwrap_or_else(|| "Monsoon Alert".into()),
                    areas: item.areas.unwrap_or_else(|| raw.location.name.clone()),
                    effective: item.effective.unwrap_or_default(),
                    expires: item.expires.unwrap_or_default(),
                    desc: item.desc.unwrap_or_default(),
                })
                .collect()
        })
        .unwrap_or_default();

    WeatherResponse {
        location: LocationInfo {
            name: raw.location.name,
            region: raw.location.region,
            country: raw.location.country,
            lat: raw.location.lat,
            lon: raw.location.lon,
            localtime: raw.location.localtime,
        },
        current: CurrentWeather {
            temp_c: raw.current.temp_c,
            feelslike_c: raw.current.feelslike_c,
            condition: WeatherCondition {
                text: raw.current.condition.text,
                icon: normalize_icon(&raw.current.condition.icon),
                code: raw.current.condition.code,
            },
            wind_kph: raw.current.wind_kph,
            wind_dir: raw.current.wind_dir,
            humidity: raw.current.humidity,
            precip_mm: raw.current.precip_mm,
            vis_km: raw.current.vis_km,
            aqi: raw.current.air_quality.map(|aq| AqiInfo {
                us_epa_index: aq.us_epa_index,
                pm2_5: aq.pm2_5,
                pm10: aq.pm10,
            }),
        },
        hourly,
        alerts,
        commute_risk,
        is_mock: false,
    }
}

fn parse_hour_minutes(time_str: &str) -> u32 {
    if let Some(hm) = time_str.split_whitespace().nth(1) {
        let mut parts = hm.split(':');
        let h: u32 = parts.next().and_then(|s| s.parse().ok()).unwrap_or(12);
        let m: u32 = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
        return h * 60 + m;
    }
    12 * 60
}

struct MetroProfile {
    name: &'static str,
    region: &'static str,
    lat: f64,
    lon: f64,
    temp_c: f64,
    precip_mm: f64,
    wind_kph: f64,
    wind_dir: &'static str,
    humidity: i32,
    vis_km: f64,
    condition: &'static str,
    code: i32,
    pm2_5: f64,
    has_alert: bool,
}

fn metro_profiles() -> Vec<MetroProfile> {
    vec![
        MetroProfile {
            name: "Chennai",
            region: "Tamil Nadu",
            lat: 13.0827,
            lon: 80.2707,
            temp_c: 28.4,
            precip_mm: 5.8,
            wind_kph: 26.5,
            wind_dir: "NE",
            humidity: 88,
            vis_km: 4.5,
            condition: "Moderate or heavy rain shower",
            code: 1243,
            pm2_5: 34.2,
            has_alert: true,
        },
        MetroProfile {
            name: "Mumbai",
            region: "Maharashtra",
            lat: 19.0760,
            lon: 72.8777,
            temp_c: 27.1,
            precip_mm: 9.2,
            wind_kph: 34.0,
            wind_dir: "WSW",
            humidity: 93,
            vis_km: 2.8,
            condition: "Heavy rain",
            code: 1195,
            pm2_5: 29.8,
            has_alert: true,
        },
        MetroProfile {
            name: "Bengaluru",
            region: "Karnataka",
            lat: 12.9716,
            lon: 77.5946,
            temp_c: 22.6,
            precip_mm: 1.4,
            wind_kph: 16.2,
            wind_dir: "W",
            humidity: 81,
            vis_km: 7.0,
            condition: "Patchy light rain",
            code: 1180,
            pm2_5: 26.5,
            has_alert: false,
        },
        MetroProfile {
            name: "Delhi",
            region: "Delhi NCR",
            lat: 28.6139,
            lon: 77.2090,
            temp_c: 25.0,
            precip_mm: 0.2,
            wind_kph: 11.5,
            wind_dir: "NW",
            humidity: 64,
            vis_km: 3.5,
            condition: "Mist & haze",
            code: 1030,
            pm2_5: 142.0,
            has_alert: false,
        },
        MetroProfile {
            name: "Hyderabad",
            region: "Telangana",
            lat: 17.3850,
            lon: 78.4867,
            temp_c: 26.3,
            precip_mm: 2.6,
            wind_kph: 19.4,
            wind_dir: "SW",
            humidity: 79,
            vis_km: 6.0,
            condition: "Light rain shower",
            code: 1240,
            pm2_5: 38.4,
            has_alert: false,
        },
        MetroProfile {
            name: "Kolkata",
            region: "West Bengal",
            lat: 22.5726,
            lon: 88.3639,
            temp_c: 27.8,
            precip_mm: 4.1,
            wind_kph: 22.8,
            wind_dir: "SSE",
            humidity: 86,
            vis_km: 5.0,
            condition: "Thundery outbreaks possible",
            code: 1087,
            pm2_5: 48.1,
            has_alert: false,
        },
    ]
}

fn build_mock_weather(city: &str) -> WeatherResponse {
    let profiles = metro_profiles();
    let lower = city.trim().to_lowercase();
    let profile = profiles
        .into_iter()
        .find(|p| p.name.to_lowercase() == lower || lower.contains(&p.name.to_lowercase()))
        .unwrap_or(MetroProfile {
            name: if city.trim().is_empty() {
                "Chennai"
            } else {
                "Pune"
            },
            region: "India",
            lat: 18.5204,
            lon: 73.8567,
            temp_c: 25.4,
            precip_mm: 1.8,
            wind_kph: 18.0,
            wind_dir: "W",
            humidity: 78,
            vis_km: 6.5,
            condition: "Light monsoon drizzle",
            code: 1183,
            pm2_5: 32.0,
            has_alert: false,
        });

    let ist = FixedOffset::east_opt(5 * 3600 + 30 * 60).expect("valid IST offset");
    let now_ist = Utc::now().with_timezone(&ist);

    // Realistic 14-hour curve with a clear "driest window" lull around hours 4–6
    let rain_factors = [
        1.0, 1.15, 0.75, 0.35, 0.10, 0.08, 0.20, 0.65, 1.10, 0.90, 0.55, 0.30, 0.25, 0.40,
    ];

    let hourly: Vec<HourlyForecast> = rain_factors
        .iter()
        .enumerate()
        .map(|(i, factor)| {
            let dt = now_ist + chrono::Duration::hours(i as i64);
            let time_str = dt.format("%Y-%m-%d %H:00").to_string();
            let precip = ((profile.precip_mm * factor) * 100.0).round() / 100.0;
            let wind = ((profile.wind_kph * (0.75 + 0.35 * factor)) * 10.0).round() / 10.0;
            let vis = (profile.vis_km + (1.0 - factor) * 3.0).clamp(1.5, 10.0);
            let chance = ((precip * 12.0 + 18.0).min(98.0)).round() as u8;
            let temp = ((profile.temp_c - (i as f64 * 0.15)) * 10.0).round() / 10.0;
            let cond_text = if precip >= 5.0 {
                "Heavy monsoon showers"
            } else if precip >= 1.5 {
                "Moderate rain"
            } else if precip >= 0.3 {
                "Light drizzle"
            } else {
                "Overcast lull"
            };
            let mins = dt.hour() * 60;
            let rush = is_rush_hour_minutes(mins);
            let risk_preview = evaluate_risk(precip, wind, vis, chance, rush);

            HourlyForecast {
                time: time_str,
                time_epoch: dt.timestamp(),
                temp_c: temp,
                feelslike_c: temp + 1.8,
                condition: WeatherCondition {
                    text: cond_text.to_string(),
                    icon: "https://cdn.weatherapi.com/weather/64x64/day/302.png".to_string(),
                    code: profile.code,
                },
                precip_mm: precip,
                chance_of_rain: chance,
                wind_kph: wind,
                wind_dir: profile.wind_dir.to_string(),
                vis_km: (vis * 10.0).round() / 10.0,
                humidity: (profile.humidity - ((1.0 - factor) * 8.0) as i32).clamp(45, 98),
                risk_preview,
            }
        })
        .collect();

    let commute_risk = compute_commute_risk(
        profile.precip_mm,
        profile.wind_kph,
        profile.vis_km,
        &hourly,
    );

    let alerts = if profile.has_alert {
        vec![WeatherAlert {
            headline: format!(
                "IMD Orange Alert: Heavy Rain & Gusty Winds in {}",
                profile.name
            ),
            severity: "Severe".to_string(),
            event: "Heavy Monsoon Rainfall".to_string(),
            areas: format!("{} Metro & Coastal Suburbs", profile.name),
            effective: now_ist.format("%Y-%m-%dT%H:%M:%S+05:30").to_string(),
            expires: (now_ist + chrono::Duration::hours(6))
                .format("%Y-%m-%dT%H:%M:%S+05:30")
                .to_string(),
            desc: "Localized waterlogging likely in low-lying arterial roads and subways. Plan commute during dry windows.".to_string(),
        }]
    } else {
        vec![]
    };

    WeatherResponse {
        location: LocationInfo {
            name: profile.name.to_string(),
            region: profile.region.to_string(),
            country: "India".to_string(),
            lat: profile.lat,
            lon: profile.lon,
            localtime: now_ist.format("%Y-%m-%d %H:%M").to_string(),
        },
        current: CurrentWeather {
            temp_c: profile.temp_c,
            feelslike_c: profile.temp_c + 2.1,
            condition: WeatherCondition {
                text: profile.condition.to_string(),
                icon: "https://cdn.weatherapi.com/weather/64x64/day/308.png".to_string(),
                code: profile.code,
            },
            wind_kph: profile.wind_kph,
            wind_dir: profile.wind_dir.to_string(),
            humidity: profile.humidity,
            precip_mm: profile.precip_mm,
            vis_km: profile.vis_km,
            aqi: Some(AqiInfo {
                us_epa_index: Some(if profile.pm2_5 > 100.0 { 4 } else { 2 }),
                pm2_5: Some(profile.pm2_5),
                pm10: Some(profile.pm2_5 * 1.45),
            }),
        },
        hourly,
        alerts,
        commute_risk,
        is_mock: true,
    }
}

fn mock_city_search(query: &str) -> Vec<CitySearchResult> {
    let catalog = vec![
        ("Chennai", "Tamil Nadu", 13.0827, 80.2707),
        ("Mumbai", "Maharashtra", 19.0760, 72.8777),
        ("Bengaluru", "Karnataka", 12.9716, 77.5946),
        ("Delhi", "Delhi", 28.6139, 77.2090),
        ("Hyderabad", "Telangana", 17.3850, 78.4867),
        ("Kolkata", "West Bengal", 22.5726, 88.3639),
        ("Pune", "Maharashtra", 18.5204, 73.8567),
        ("Kochi", "Kerala", 9.9312, 76.2673),
        ("Ahmedabad", "Gujarat", 23.0225, 72.5714),
        ("Jaipur", "Rajasthan", 26.9124, 75.7873),
        ("Gurugram", "Haryana", 28.4595, 77.0266),
        ("Noida", "Uttar Pradesh", 28.5355, 77.3910),
    ];

    let q = query.trim().to_lowercase();
    catalog
        .into_iter()
        .enumerate()
        .filter(|(_, (name, region, _, _))| {
            q.is_empty()
                || name.to_lowercase().contains(&q)
                || region.to_lowercase().contains(&q)
        })
        .map(|(idx, (name, region, lat, lon))| CitySearchResult {
            id: Some((idx + 1) as i64),
            name: name.to_string(),
            region: region.to_string(),
            country: "India".to_string(),
            lat,
            lon,
            url: Some(format!("{}-india", name.to_lowercase())),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_india_query_disambiguates_indian_metros() {
        assert_eq!(resolve_india_query("Delhi"), "New Delhi, India");
        assert_eq!(resolve_india_query("delhi ncr"), "New Delhi, India");
        assert_eq!(resolve_india_query("Hyderabad"), "Hyderabad, India");
        assert_eq!(resolve_india_query("Pune"), "Pune, India");
        assert_eq!(resolve_india_query("Kochi, Kerala"), "Kochi, Kerala");
    }
}
