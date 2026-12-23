/** Shapes returned by the "latest financials vs forecast" endpoints. */

export type PeriodType = 'interim' | 'annual';

export interface LineRow {
  key: string;
  label: string;
  is_cost: boolean;
  forecast: number | null;
  factor: number | null;
  prorated: number | null;
  actual: number | null;
  /** Negative in an interim period, so shown as reported. */
  forecast_not_prorated: boolean;
  actual_not_prorated: boolean;
  derived: boolean;
  variance: number | null;
  variance_pct: number | null;
  favourable: boolean | null;
  status: string | null;
  annualised: number | null;
  ltm: number | null;
  prior_fy: number | null;
  prior_interim: number | null;
  one_off: number;
  fx_effect: number | null;
}

export interface RatioRow {
  key: string;
  label: string;
  forecast: number | null;
  prorated: number | null;
  actual: number | null;
  difference: number | null;
  favourable: boolean | null;
  ltm: number | null;
}

export interface BasisView {
  basis: string;
  basis_label: string;
  factor: number;
  rows: LineRow[];
  ratios: RatioRow[];
}

export interface StreamRow {
  name: string;
  forecast: number | null;
  factor: number;
  prorated: number | null;
  actual: number | null;
  annualised: number | null;
  ltm: number | null;
  variance: number | null;
  variance_pct: number | null;
  favourable: boolean | null;
  status: string | null;
}

export interface RunRate {
  achieved_per_month: number | null;
  required_per_month: number | null;
  months_left: number | null;
  annualised: number | null;
  annualised_pct_of_forecast: number | null;
}

export interface TrendPoint {
  months: number;
  label: string;
  revenue: number | null;
  revenue_straight: number | null;
  revenue_seasonal: number | null;
  ebitda: number | null;
  ebitda_straight: number | null;
  ebitda_seasonal: number | null;
}

export interface Explanation {
  key: string;
  label: string;
  market_data: string;
  source: string;
  cause: string | null;
  cause_label: string | null;
}

export interface TrackResult extends BasisView {
  fiscal_year: number;
  available_years: number[];
  period_label: string;
  is_annual: boolean;
  months_covered: number;
  alternatives: BasisView[];
  forecast_source: string | null;
  forecast_derived: boolean;
  forecast_label: string | null;
  has_management_forecast: boolean;
  has_model_forecast: boolean;
  streams: StreamRow[];
  one_offs: { line: string; amount: number; note?: string }[];
  run_rate: { revenue: RunRate | null; ebitda: RunRate | null };
  trend: { fiscal_year: number; has_forecast: boolean; points: TrendPoint[] }[];
  balance: { nwc?: number; net_debt?: number };
  bands: { on_track: number; watch: number };
  notes: string[];
  /** Absent until the API that stores them is deployed. */
  explanations?: Explanation[];
}

export interface TrackingSettings {
  mode: 'tracking_only' | 'roll_forward';
  pro_rata_basis: 'seasonal_prior_year' | 'time' | 'manual';
  manual_seasonality: Record<string, number> | null;
  variance_bands: { on_track: number; watch: number };
  baseline_version: string | null;
  forecast_source: 'model' | 'management';
  include_in_report: boolean;
  ev_change_limit: number;
}

export interface Tracking {
  settings: TrackingSettings;
  currency: string | null;
  unit: string | null;
  fye: string;
  baseline: {
    id: string;
    version_no: number;
    ev: number | null;
    equity_value: number | null;
    valuation_date: string | null;
    is_current: boolean;
    same_model_as_current: boolean;
    frozen: boolean;
  } | null;
  current: {
    id: string;
    version_no: number;
    ev: number | null;
    equity_value: number | null;
    trigger: string;
    roll_forward: { label: string; bridge?: Bridge } | null;
  } | null;
  stream_names: string[];
  mapping: { y: number; from: string; to: string; fiscal_years: { fiscal_year: number; months: number }[] }[];
  checks: { code: string; message: string }[];
  result: TrackResult | null;
  commentary?: string[];
  ai_commentary?: string[];
}

export interface Bridge {
  ev_before: number;
  ev_after: number;
  delta_ev: number;
  delta_ev_pct: number | null;
  limit: number;
  exceeds_limit: boolean;
}

export interface ActualsPreview extends Bridge {
  equity_before: number;
  equity_after: number;
  period_label: string;
  baseline_version_no: number;
  notes: string[];
  currency: string | null;
  unit: string | null;
}

export interface RollForwardPreview extends ActualsPreview {
  basis_label: string;
  years: { y: number; baseline_fcff: number; fcff: number; delta_fcff: number; discount_factor: number; delta_ev: number }[];
}

export interface RebasePreview extends ActualsPreview {
  formula: string;
  valuation_date: string;
  diff: { key: string; label: string; from: string; to: string; changed: boolean }[];
}

export const STATUS: Record<string, { label: string; variant: 'success' | 'warning' | 'danger' | 'info' | 'neutral' }> = {
  on_track: { label: 'On track', variant: 'success' },
  ahead: { label: 'Ahead', variant: 'success' },
  watch: { label: 'Watch', variant: 'warning' },
  off_track: { label: 'Off track', variant: 'danger' },
  unforecast: { label: 'Unforecast revenue', variant: 'info' },
  not_launched: { label: 'Not launched', variant: 'neutral' },
};

export const BASIS_NAMES: Record<string, string> = {
  management_accounts: 'Management',
  reviewed: 'Reviewed',
  audited: 'Audited',
};
