use chrono::{FixedOffset, Timelike, Utc};

use crate::models::{
    CommuteRisk, DriestWindow, HourlyForecast, HourlyRiskPreview, TwoWheelerRisk,
};

/// Returns the current IST (`UTC+05:30`) date-time and whether it falls in peak rush hour:
/// Morning: 08:00–11:00 IST, Evening: 17:30–21:00 IST.
pub fn current_ist_rush_hour() -> (String, bool) {
    let ist_offset = FixedOffset::east_opt(5 * 3600 + 30 * 60).expect("valid IST offset");
    let now_ist = Utc::now().with_timezone(&ist_offset);
    let mins = now_ist.hour() * 60 + now_ist.minute();
    let is_rush = is_rush_hour_minutes(mins);
    (now_ist.format("%Y-%m-%d %H:%M IST").to_string(), is_rush)
}

/// Checks if a minute-of-day (0..1440) falls within Indian metro peak rush hours.
pub fn is_rush_hour_minutes(mins_of_day: u32) -> bool {
    let morning = (8 * 60)..=(11 * 60);
    let evening = (17 * 60 + 30)..=(21 * 60);
    morning.contains(&mins_of_day) || evening.contains(&mins_of_day)
}

/// Computes a risk snapshot for given weather parameters and rush-hour status.
pub fn evaluate_risk(
    precip_mm: f64,
    wind_kph: f64,
    vis_km: f64,
    chance_of_rain_next_2h: u8,
    is_rush_hour: bool,
) -> HourlyRiskPreview {
    // Weighted hazard score for two-wheelers
    let mut hazard_score: f64 = 0.0;
    hazard_score += precip_mm * 5.5;
    hazard_score += (wind_kph - 12.0).max(0.0) * 0.9;
    if vis_km < 6.0 {
        hazard_score += (6.0 - vis_km) * 6.5;
    }
    hazard_score += (chance_of_rain_next_2h as f64) * 0.22;

    let (two_wheeler_risk, two_wheeler_advice) = if hazard_score >= 55.0 || precip_mm >= 8.0 || vis_km <= 2.0 {
        (
            TwoWheelerRisk::Severe,
            "Severe waterlogging & low visibility; avoid flyovers and underpasses".to_string(),
        )
    } else if hazard_score >= 35.0 || precip_mm >= 3.5 || wind_kph >= 35.0 {
        (
            TwoWheelerRisk::High,
            "Hydroplaning risk on arterial roads; avoid flyovers & wear high-vis gear".to_string(),
        )
    } else if hazard_score >= 18.0 || precip_mm >= 0.8 || chance_of_rain_next_2h >= 55 {
        (
            TwoWheelerRisk::Moderate,
            "Slick stretches & gusty crosswinds; keep braking distance double".to_string(),
        )
    } else {
        (
            TwoWheelerRisk::Low,
            "Clear grip and stable visibility for two-wheeler commutes".to_string(),
        )
    };

    // Cab surge likelihood (0–100)
    let mut surge: f64 = 12.0;
    surge += precip_mm * 7.2;
    surge += (chance_of_rain_next_2h as f64) * 0.35;
    if wind_kph >= 30.0 {
        surge += 8.0;
    }
    if vis_km < 4.0 {
        surge += 10.0;
    }
    if is_rush_hour {
        surge += 24.0;
    }
    let cab_surge_likelihood = surge.round().clamp(0.0, 100.0) as u8;

    let cab_surge_label = if cab_surge_likelihood >= 70 {
        "High Surge Likely".to_string()
    } else if cab_surge_likelihood >= 40 {
        "Rising".to_string()
    } else {
        "Normal".to_string()
    };

    let overall_verdict = match two_wheeler_risk {
        TwoWheelerRisk::Severe => "Work From Home / Delay".to_string(),
        TwoWheelerRisk::High => "Wait 30–60 Mins".to_string(),
        TwoWheelerRisk::Moderate if cab_surge_likelihood >= 75 => "Wait 30–60 Mins".to_string(),
        _ => "Leave Now".to_string(),
    };

    HourlyRiskPreview {
        two_wheeler_risk,
        two_wheeler_advice,
        cab_surge_likelihood,
        cab_surge_label,
        overall_verdict,
    }
}

/// Finds the optimal 2-hour contiguous commute window within the next 12 hours
/// minimizing combined precipitation and wind.
pub fn find_driest_window(hourly: &[HourlyForecast]) -> DriestWindow {
    let slice_len = hourly.len().min(12);
    if slice_len == 0 {
        return DriestWindow {
            start_index: 0,
            end_index: 0,
            start_time: "--:--".to_string(),
            end_time: "--:--".to_string(),
            avg_precip_mm: 0.0,
            avg_wind_kph: 0.0,
            summary: "No hourly data available".to_string(),
        };
    }

    if slice_len == 1 {
        let h = &hourly[0];
        return DriestWindow {
            start_index: 0,
            end_index: 0,
            start_time: short_hour(&h.time),
            end_time: short_hour(&h.time),
            avg_precip_mm: round2(h.precip_mm),
            avg_wind_kph: round2(h.wind_kph),
            summary: format!("Best available slot around {}", short_hour(&h.time)),
        };
    }

    let mut best_idx = 0usize;
    let mut best_score = f64::MAX;

    for i in 0..(slice_len - 1) {
        let a = &hourly[i];
        let b = &hourly[i + 1];
        // Combined score: precipitation weighted heavily, plus wind factor
        let avg_precip = (a.precip_mm + b.precip_mm) / 2.0;
        let avg_wind = (a.wind_kph + b.wind_kph) / 2.0;
        let avg_chance = ((a.chance_of_rain as f64) + (b.chance_of_rain as f64)) / 2.0;
        let score = avg_precip * 10.0 + avg_wind * 0.25 + avg_chance * 0.08;
        if score < best_score {
            best_score = score;
            best_idx = i;
        }
    }

    let a = &hourly[best_idx];
    let b = &hourly[best_idx + 1];
    let avg_precip = round2((a.precip_mm + b.precip_mm) / 2.0);
    let avg_wind = round2((a.wind_kph + b.wind_kph) / 2.0);
    let start_label = short_hour(&a.time);
    let end_label = short_hour(&b.time);

    let summary = if avg_precip < 0.3 {
        format!("Driest 2h window: {start_label}–{end_label} (minimal rain)")
    } else {
        format!("Lowest rain lull: {start_label}–{end_label} ({avg_precip:.1} mm/hr avg)")
    };

    DriestWindow {
        start_index: best_idx,
        end_index: best_idx + 1,
        start_time: start_label,
        end_time: end_label,
        avg_precip_mm: avg_precip,
        avg_wind_kph: avg_wind,
        summary,
    }
}

/// Computes the top-level `CommuteRisk` from current conditions and the next 12 hours.
pub fn compute_commute_risk(
    current_precip_mm: f64,
    current_wind_kph: f64,
    current_vis_km: f64,
    hourly: &[HourlyForecast],
) -> CommuteRisk {
    let (ist_time, is_rush_hour) = current_ist_rush_hour();
    let next_2h_chance = hourly
        .iter()
        .take(2)
        .map(|h| h.chance_of_rain)
        .max()
        .unwrap_or(0);

    let preview = evaluate_risk(
        current_precip_mm,
        current_wind_kph,
        current_vis_km,
        next_2h_chance,
        is_rush_hour,
    );
    let driest_window = find_driest_window(hourly);

    CommuteRisk {
        two_wheeler_risk: preview.two_wheeler_risk,
        two_wheeler_advice: preview.two_wheeler_advice,
        cab_surge_likelihood: preview.cab_surge_likelihood,
        cab_surge_label: preview.cab_surge_label,
        overall_verdict: preview.overall_verdict,
        is_rush_hour,
        ist_time,
        driest_window,
    }
}

fn short_hour(time_str: &str) -> String {
    time_str
        .split_whitespace()
        .nth(1)
        .unwrap_or(time_str)
        .to_string()
}

fn round2(val: f64) -> f64 {
    (val * 100.0).round() / 100.0
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::WeatherCondition;

    fn mock_hour(time: &str, precip_mm: f64, wind_kph: f64, chance: u8) -> HourlyForecast {
        HourlyForecast {
            time: time.to_string(),
            time_epoch: 0,
            temp_c: 27.0,
            feelslike_c: 29.0,
            condition: WeatherCondition {
                text: "Rain".to_string(),
                icon: "".to_string(),
                code: 1000,
            },
            precip_mm,
            chance_of_rain: chance,
            wind_kph,
            wind_dir: "W".to_string(),
            vis_km: 6.0,
            humidity: 80,
            risk_preview: evaluate_risk(precip_mm, wind_kph, 6.0, chance, false),
        }
    }

    #[test]
    fn rush_hour_windows_match_ist_schedule() {
        assert!(is_rush_hour_minutes(8 * 60)); // 08:00
        assert!(is_rush_hour_minutes(10 * 60 + 30)); // 10:30
        assert!(!is_rush_hour_minutes(13 * 60)); // 13:00 off-peak
        assert!(is_rush_hour_minutes(17 * 60 + 30)); // 17:30
        assert!(is_rush_hour_minutes(20 * 60 + 45)); // 20:45
        assert!(!is_rush_hour_minutes(22 * 60)); // 22:00 off-peak
    }

    #[test]
    fn evaluate_risk_escalates_with_rain_and_rush_hour() {
        let low = evaluate_risk(0.0, 10.0, 10.0, 10, false);
        assert_eq!(low.two_wheeler_risk, TwoWheelerRisk::Low);
        assert_eq!(low.overall_verdict, "Leave Now");
        assert!(low.cab_surge_likelihood < 40);

        let severe = evaluate_risk(10.0, 38.0, 1.8, 95, true);
        assert_eq!(severe.two_wheeler_risk, TwoWheelerRisk::Severe);
        assert_eq!(severe.overall_verdict, "Work From Home / Delay");
        assert_eq!(severe.cab_surge_likelihood, 100);
        assert_eq!(severe.cab_surge_label, "High Surge Likely");
    }

    #[test]
    fn driest_window_picks_lowest_rain_two_hour_slot() {
        let hours = vec![
            mock_hour("2026-12-03 18:00", 6.0, 25.0, 80),
            mock_hour("2026-12-03 19:00", 4.5, 22.0, 70),
            mock_hour("2026-12-03 20:00", 0.1, 10.0, 15),
            mock_hour("2026-12-03 21:00", 0.2, 12.0, 20),
            mock_hour("2026-12-03 22:00", 5.0, 20.0, 75),
        ];

        let window = find_driest_window(&hours);
        assert_eq!(window.start_index, 2);
        assert_eq!(window.end_index, 3);
        assert_eq!(window.start_time, "20:00");
        assert_eq!(window.end_time, "21:00");
        assert!((window.avg_precip_mm - 0.15).abs() < 0.01);
    }

    #[test]
    fn driest_window_handles_empty_and_single_hour() {
        let empty = find_driest_window(&[]);
        assert_eq!(empty.start_time, "--:--");

        let single = find_driest_window(&[mock_hour("2026-12-03 18:00", 1.0, 12.0, 30)]);
        assert_eq!(single.start_index, 0);
        assert_eq!(single.end_index, 0);
        assert_eq!(single.start_time, "18:00");
    }
}
