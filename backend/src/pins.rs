use chrono::Utc;
use moka::future::Cache;
use std::time::Duration;
use uuid::Uuid;

use crate::models::{CreatePinRequest, PinSeverity, WaterloggingPin};

/// Creates a Moka cache for crowdsourced pins with a 2-hour TTL.
pub fn create_pins_cache() -> Cache<Uuid, WaterloggingPin> {
    Cache::builder()
        .time_to_live(Duration::from_secs(2 * 60 * 60))
        .max_capacity(5_000)
        .build()
}

/// Seeds 3–4 realistic demo waterlogging pins for each major Indian metro on startup.
#[allow(dead_code)]
pub async fn seed_demo_pins(cache: &Cache<Uuid, WaterloggingPin>) {
    let now = Utc::now().to_rfc3339();
    let seeds: Vec<(&str, f64, f64, PinSeverity, &str)> = vec![
        // Chennai
        ("Chennai", 13.0604, 80.2496, PinSeverity::TrafficStalled, "Valluvar Kottam underpass flooded; traffic diverted"),
        ("Chennai", 13.0067, 80.2206, PinSeverity::AnkleDeep, "Guindy Kathipara service road ankle-deep water"),
        ("Chennai", 13.0878, 80.2785, PinSeverity::Clear, "Anna Salai near LIC moving smoothly"),
        ("Chennai", 12.9815, 80.2180, PinSeverity::AnkleDeep, "Velachery bypass slow due to puddles"),
        // Mumbai
        ("Mumbai", 19.1197, 72.8464, PinSeverity::TrafficStalled, "Andheri Subway closed — knee-deep waterlogging"),
        ("Mumbai", 19.0176, 72.8562, PinSeverity::AnkleDeep, "Dadar TT circle slow crawl, water on left lane"),
        ("Mumbai", 19.0596, 72.8295, PinSeverity::Clear, "Bandra West Linking Rd clear & drained"),
        ("Mumbai", 19.0728, 72.8826, PinSeverity::AnkleDeep, "Sion-Kurla stretch waterlogged near bus depot"),
        // Bengaluru
        ("Bengaluru", 12.9279, 77.6271, PinSeverity::TrafficStalled, "Silk Board junction heavy bottleneck + water"),
        ("Bengaluru", 12.9592, 77.6974, PinSeverity::AnkleDeep, "ORR Marathahalli underpass slow moving"),
        ("Bengaluru", 12.9784, 77.6408, PinSeverity::Clear, "Indiranagar 100ft Rd clear for two-wheelers"),
        // Delhi
        ("Delhi", 28.6328, 77.2197, PinSeverity::AnkleDeep, "Minto Bridge approach minor waterlogging"),
        ("Delhi", 28.5672, 77.2100, PinSeverity::Clear, "AIIMS flyover dry & fast"),
        ("Delhi", 28.6517, 77.1905, PinSeverity::TrafficStalled, "Karol Bagh arterial stretch backed up"),
        // Hyderabad
        ("Hyderabad", 17.4401, 78.3489, PinSeverity::AnkleDeep, "Gachibowli ORR exit puddle formation"),
        ("Hyderabad", 17.4326, 78.4071, PinSeverity::TrafficStalled, "Jubilee Hills checkpost slow traffic in rain"),
        ("Hyderabad", 17.4126, 78.4398, PinSeverity::Clear, "Banjara Hills Rd No. 12 clear"),
        // Kolkata
        ("Kolkata", 22.5726, 88.3639, PinSeverity::AnkleDeep, "Central Avenue near MG Road ankle-deep water"),
        ("Kolkata", 22.5448, 88.3426, PinSeverity::Clear, "Park Street flyover clear"),
        ("Kolkata", 22.5958, 88.4146, PinSeverity::TrafficStalled, "EM Bypass Chingrighata crossing stalled"),
    ];

    for (idx, (city, lat, lng, severity, note)) in seeds.into_iter().enumerate() {
        let pin = WaterloggingPin {
            id: Uuid::new_v4(),
            lat,
            lng,
            city: city.to_string(),
            severity,
            note: Some(note.to_string()),
            confirmations: ((idx % 4) + 1) as u32,
            created_at: now.clone(),
        };
        cache.insert(pin.id, pin).await;
    }
}

/// Seeds starter junction pins for a specific city dynamically based on live `precip_mm`.
/// Falls back to generating nearby arterial pins around `(lat, lng)` for any Indian city.
pub async fn seed_city_for_weather_with_coords(
    cache: &Cache<Uuid, WaterloggingPin>,
    city: &str,
    precip_mm: f64,
    coords: Option<(f64, f64)>,
) {
    if !list_pins_for_city(cache, city).is_empty() {
        return;
    }

    let mut hotspots: Vec<(&str, f64, f64, &str, &str)> = match city.trim().to_lowercase().as_str() {
        "chennai" => vec![
            ("Chennai", 13.0604, 80.2496, "Valluvar Kottam underpass", "Heavy pooling & diversion"),
            ("Chennai", 13.0067, 80.2206, "Guindy Kathipara service road", "Ankle-deep water on ramp"),
            ("Chennai", 13.0878, 80.2785, "Anna Salai near LIC", "Minor curb puddles"),
            ("Chennai", 12.9815, 80.2180, "Velachery bypass", "Slow traffic due to water"),
        ],
        "mumbai" => vec![
            ("Mumbai", 19.1197, 72.8464, "Andheri Subway", "Knee-deep waterlogging; closed"),
            ("Mumbai", 19.0176, 72.8562, "Dadar TT circle", "Water on left lane"),
            ("Mumbai", 19.0596, 72.8295, "Bandra West Linking Rd", "Drained & moving"),
            ("Mumbai", 19.0728, 72.8826, "Sion-Kurla stretch", "Waterlogged near bus depot"),
        ],
        "bengaluru" => vec![
            ("Bengaluru", 12.9279, 77.6271, "Silk Board junction", "Heavy bottleneck + water"),
            ("Bengaluru", 12.9592, 77.6974, "ORR Marathahalli underpass", "Slow moving puddles"),
            ("Bengaluru", 12.9784, 77.6408, "Indiranagar 100ft Rd", "Clear for two-wheelers"),
        ],
        "delhi" => vec![
            ("Delhi", 28.6328, 77.2197, "Minto Bridge approach", "Waterlogging risk"),
            ("Delhi", 28.5672, 77.2100, "AIIMS flyover", "Fast & clear"),
            ("Delhi", 28.6517, 77.1905, "Karol Bagh arterial stretch", "Slow traffic"),
        ],
        "hyderabad" => vec![
            ("Hyderabad", 17.4401, 78.3489, "Gachibowli ORR exit", "Puddle formation"),
            ("Hyderabad", 17.4326, 78.4071, "Jubilee Hills checkpost", "Slow traffic in rain"),
            ("Hyderabad", 17.4126, 78.4398, "Banjara Hills Rd No. 12", "Clear road"),
        ],
        "kolkata" => vec![
            ("Kolkata", 22.5726, 88.3639, "Central Avenue near MG Road", "Ankle-deep water"),
            ("Kolkata", 22.5448, 88.3426, "Park Street flyover", "Clear road"),
            ("Kolkata", 22.5958, 88.4146, "EM Bypass Chingrighata", "Stalled traffic"),
        ],
        _ => Vec::new(),
    };

    if hotspots.is_empty() {
        if let Some((base_lat, base_lng)) = coords {
            let clean_city = city.trim();
            hotspots = vec![
                (clean_city, base_lat + 0.012, base_lng - 0.010, "Central Arterial Junction", "Waterlogging reported on service road"),
                (clean_city, base_lat - 0.009, base_lng + 0.014, "Main Flyover Approach", "Ankle-deep pooling near ramp"),
                (clean_city, base_lat + 0.004, base_lng + 0.008, "Ring Road Stretch", "Moving smoothly"),
            ];
        } else {
            return;
        }
    }

    let now = Utc::now().to_rfc3339();
    for (idx, (c, lat, lng, spot, wet_note)) in hotspots.into_iter().enumerate() {
        let (severity, note) = if precip_mm >= 4.0 {
            let sev = match idx {
                0 => PinSeverity::TrafficStalled,
                2 => PinSeverity::Clear,
                _ => PinSeverity::AnkleDeep,
            };
            (sev, format!("{spot} — {wet_note}"))
        } else if precip_mm >= 0.5 {
            let sev = if idx == 1 {
                PinSeverity::AnkleDeep
            } else {
                PinSeverity::Clear
            };
            let desc = if sev == PinSeverity::Clear {
                format!("{spot} — damp but moving smoothly")
            } else {
                format!("{spot} — {wet_note}")
            };
            (sev, desc)
        } else {
            (
                PinSeverity::Clear,
                format!("{spot} — dry & moving smoothly"),
            )
        };

        let pin = WaterloggingPin {
            id: Uuid::new_v4(),
            lat,
            lng,
            city: c.to_string(),
            severity,
            note: Some(note),
            confirmations: 1,
            created_at: now.clone(),
        };
        cache.insert(pin.id, pin).await;
    }
}

#[allow(dead_code)]
pub async fn seed_city_for_weather(
    cache: &Cache<Uuid, WaterloggingPin>,
    city: &str,
    precip_mm: f64,
) {
    seed_city_for_weather_with_coords(cache, city, precip_mm, None).await;
}

/// Lists active pins filtered by city (case-insensitive) or all if city is empty.
pub fn list_pins_for_city(cache: &Cache<Uuid, WaterloggingPin>, city: &str) -> Vec<WaterloggingPin> {
    let target = city.trim().to_lowercase();
    let mut pins: Vec<WaterloggingPin> = cache
        .iter()
        .map(|(_, v)| v)
        .filter(|pin| target.is_empty() || pin.city.to_lowercase() == target)
        .collect();
    pins.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    pins
}

/// Creates a new `WaterloggingPin` and inserts it into the Moka cache.
pub async fn create_pin(
    cache: &Cache<Uuid, WaterloggingPin>,
    req: CreatePinRequest,
) -> WaterloggingPin {
    let pin = WaterloggingPin {
        id: Uuid::new_v4(),
        lat: req.lat,
        lng: req.lng,
        city: req.city.trim().to_string(),
        severity: req.severity,
        note: req.note.and_then(|n| {
            let trimmed = n.trim().to_string();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed)
            }
        }),
        confirmations: 1,
        created_at: Utc::now().to_rfc3339(),
    };
    cache.insert(pin.id, pin.clone()).await;
    pin
}

/// Increments the community confirmation count for an active pin.
pub async fn confirm_pin(
    cache: &Cache<Uuid, WaterloggingPin>,
    id: Uuid,
) -> Option<WaterloggingPin> {
    let mut pin = cache.get(&id).await?;
    pin.confirmations = pin.confirmations.saturating_add(1);
    cache.insert(id, pin.clone()).await;
    Some(pin)
}

/// Marks a flooded pin as cleared/drained by a commuter.
pub async fn resolve_pin(
    cache: &Cache<Uuid, WaterloggingPin>,
    id: Uuid,
) -> Option<WaterloggingPin> {
    let mut pin = cache.get(&id).await?;
    pin.severity = PinSeverity::Clear;
    pin.confirmations = pin.confirmations.saturating_add(1);
    let updated_note = match pin.note.take() {
        Some(existing) if !existing.contains("Marked drained") => {
            Some(format!("{existing} • Marked drained"))
        }
        Some(existing) => Some(existing),
        None => Some("Marked drained by commuter".to_string()),
    };
    pin.note = updated_note;
    cache.insert(id, pin.clone()).await;
    Some(pin)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn seed_and_filter_pins_by_city_case_insensitively() {
        let cache = create_pins_cache();
        seed_demo_pins(&cache).await;

        let chennai = list_pins_for_city(&cache, "chennai");
        assert!(chennai.len() >= 3);
        assert!(chennai.iter().all(|p| p.city == "Chennai"));

        let all = list_pins_for_city(&cache, "");
        assert!(all.len() >= 18);
    }

    #[tokio::test]
    async fn create_confirm_and_resolve_pin_lifecycle() {
        let cache = create_pins_cache();
        let created = create_pin(
            &cache,
            CreatePinRequest {
                lat: 13.05,
                lng: 80.25,
                city: " Chennai ".to_string(),
                severity: PinSeverity::TrafficStalled,
                note: Some("  Subway flooded  ".to_string()),
            },
        )
        .await;

        assert_eq!(created.city, "Chennai");
        assert_eq!(created.note.as_deref(), Some("Subway flooded"));
        assert_eq!(created.confirmations, 1);

        let confirmed = confirm_pin(&cache, created.id).await.expect("pin exists");
        assert_eq!(confirmed.confirmations, 2);

        let resolved = resolve_pin(&cache, created.id).await.expect("pin exists");
        assert_eq!(resolved.severity, PinSeverity::Clear);
        assert_eq!(resolved.confirmations, 3);
        assert!(resolved
            .note
            .as_deref()
            .unwrap_or("")
            .contains("Marked drained"));

        assert!(confirm_pin(&cache, Uuid::new_v4()).await.is_none());
        assert!(resolve_pin(&cache, Uuid::new_v4()).await.is_none());
    }

    #[tokio::test]
    async fn seed_city_for_weather_adapts_to_rainfall() {
        let dry_cache = create_pins_cache();
        seed_city_for_weather(&dry_cache, "Chennai", 0.0).await;
        let dry_pins = list_pins_for_city(&dry_cache, "Chennai");
        assert_eq!(dry_pins.len(), 4);
        assert!(dry_pins.iter().all(|p| p.severity == PinSeverity::Clear));

        let wet_cache = create_pins_cache();
        seed_city_for_weather(&wet_cache, "Mumbai", 6.5).await;
        let wet_pins = list_pins_for_city(&wet_cache, "Mumbai");
        assert_eq!(wet_pins.len(), 4);
        assert!(wet_pins.iter().any(|p| p.severity == PinSeverity::TrafficStalled));
        assert!(wet_pins.iter().any(|p| p.severity == PinSeverity::AnkleDeep));
    }
}
