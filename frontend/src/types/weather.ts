export type TwoWheelerRisk = "Low" | "Moderate" | "High" | "Severe";

export type PinSeverity = "ankle_deep" | "traffic_stalled" | "clear";

export interface LocationInfo {
  name: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
  localtime: string;
}

export interface WeatherCondition {
  text: string;
  icon: string;
  code: number;
}

export interface AqiInfo {
  us_epa_index: number | null;
  pm2_5: number | null;
  pm10: number | null;
}

export interface CurrentWeather {
  temp_c: number;
  feelslike_c: number;
  condition: WeatherCondition;
  wind_kph: number;
  wind_dir: string;
  humidity: number;
  precip_mm: number;
  vis_km: number;
  aqi: AqiInfo | null;
}

export interface HourlyRiskPreview {
  two_wheeler_risk: TwoWheelerRisk;
  two_wheeler_advice: string;
  cab_surge_likelihood: number;
  cab_surge_label: string;
  overall_verdict: string;
}

export interface HourlyForecast {
  time: string;
  time_epoch: number;
  temp_c: number;
  feelslike_c: number;
  condition: WeatherCondition;
  precip_mm: number;
  chance_of_rain: number;
  wind_kph: number;
  wind_dir: string;
  vis_km: number;
  humidity: number;
  risk_preview: HourlyRiskPreview;
}

export interface WeatherAlert {
  headline: string;
  severity: string;
  event: string;
  areas: string;
  effective: string;
  expires: string;
  desc: string;
}

export interface DriestWindow {
  start_index: number;
  end_index: number;
  start_time: string;
  end_time: string;
  avg_precip_mm: number;
  avg_wind_kph: number;
  summary: string;
}

export interface CommuteRisk {
  two_wheeler_risk: TwoWheelerRisk;
  two_wheeler_advice: string;
  cab_surge_likelihood: number;
  cab_surge_label: string;
  overall_verdict: string;
  is_rush_hour: boolean;
  ist_time: string;
  driest_window: DriestWindow;
}

export interface WeatherResponse {
  location: LocationInfo;
  current: CurrentWeather;
  hourly: HourlyForecast[];
  alerts: WeatherAlert[];
  commute_risk: CommuteRisk;
  is_mock: boolean;
}

export interface MetroSummary {
  city: string;
  temp_c: number;
  precip_mm: number;
  two_wheeler_risk: TwoWheelerRisk;
  cab_surge_likelihood: number;
  overall_verdict: string;
  active_pins: number;
  is_mock: boolean;
}

export interface CitySearchResult {
  id: number | null;
  name: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
  url: string | null;
}

export interface WaterloggingPin {
  id: string;
  lat: number;
  lng: number;
  city: string;
  severity: PinSeverity;
  note: string | null;
  confirmations?: number;
  created_at: string;
}

export interface CreatePinRequest {
  lat: number;
  lng: number;
  city: string;
  severity: PinSeverity;
  note?: string;
}

export interface PinBroadcastMessage {
  event: "pin_created" | "pin_updated";
  pin: WaterloggingPin;
}
