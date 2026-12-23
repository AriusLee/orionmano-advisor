'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Download, Loader2, Plus, Settings2, Sparkles, Target } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, apiJson, uploadUrl } from '@/lib/api';
import { cn } from '@/lib/utils';
import { STATUS, type BasisView, type RunRate, type Tracking, type TrackingSettings, type TrackResult } from '@/lib/actuals';
import { fmtDate, fmtMoney, fmtNumber, fmtPct } from '@/lib/valuation-format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ActualsRunDialog } from '@/components/valuation/actuals-run-dialogs';
import { LatestFinancialsDialog } from '@/components/valuation/latest-financials-dialog';
import { TrendChart } from '@/components/valuation/trend-chart';
import { ValuationNav, ValuationPageHeader } from '@/components/valuation/valuation-nav';

const TH = 'px-3 py-2 text-right text-xs font-medium text-muted-foreground';
const TD = 'px-3 py-2 text-right font-mono tabular-nums';

function tone(favourable: boolean | null): string {
  if (favourable == null) return '';
  return favourable ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400';
}

function StatusBadge({ status }: { status: string | null }) {
  const s = status ? STATUS[status] : null;
  return s ? <Badge variant={s.variant}>{s.label}</Badge> : <span className="text-muted-foreground">—</span>;
}

export default function ActualVsForecastPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Tracking | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [basis, setBasis] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'add' | 'settings' | 'roll-forward' | 'rebase' | null>(null);
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(() => {
    return apiJson<Tracking>(`/companies/${id}/financials/actual-vs-forecast${year ? `?fiscal_year=${year}` : ''}`)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the comparison'));
  }, [id, year]);

  useEffect(() => {
    load();
  }, [load]);

  const download = async () => {
    setDownloading(true);
    try {
      const r = await apiJson<{ xlsx_url: string; computed: boolean }>(`/companies/${id}/financials/actual-vs-forecast/workpaper`, {
        method: 'POST',
        body: JSON.stringify({ fiscal_year: year }),
      });
      if (!r.computed) toast.info('Open the file in Excel to calculate its formulas.');
      window.location.href = uploadUrl(r.xlsx_url)!;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setDownloading(false);
    }
  };

  const r = data?.result ?? null;
  const views: BasisView[] = r ? [r, ...r.alternatives] : [];
  const view = views.find((v) => v.basis === basis) ?? views[0];
  const unit = [data?.currency, data?.unit].filter(Boolean).join(' ');

  return (
    <div className="space-y-6 pb-16">
      <ValuationPageHeader
        icon={Target}
        title="Actual vs forecast"
        description="The latest interim or annual results against the forecast behind the valuation. Tracking only: nothing here changes the valuation unless you roll it forward or re-base it."
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setDialog('add')} className="cursor-pointer"><Plus /> Add latest financials</Button>
            <Button variant="outline" onClick={() => setDialog('settings')} disabled={!data} className="cursor-pointer"><Settings2 /> Settings</Button>
            <Button variant="outline" onClick={download} disabled={!r || !data?.baseline || downloading} className="cursor-pointer">
              {downloading ? <Loader2 className="animate-spin" /> : <Download />} Excel
            </Button>
          </div>
        }
      />
      <ValuationNav companyId={id} />

      {error ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          <p>{error}</p>
          <p><Link href={`/companies/${id}/settings`} className="cursor-pointer text-primary hover:underline">Open company settings</Link></p>
        </Card>
      ) : !data ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          {data.checks.map((c) => (
            <div key={c.code} className="flex gap-2 rounded-md bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <p>{c.message}</p>
            </div>
          ))}
          {!r || !view ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              No actual results fall in a year the forecast covers yet. Add the latest interim or annual figures to start tracking.
            </Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <NativeSelect aria-label="Fiscal year" value={r.fiscal_year} onChange={(e) => setYear(Number(e.target.value))} className="w-auto">
                  {r.available_years.map((y) => <option key={y} value={y}>FY{y}</option>)}
                </NativeSelect>
                <span className="font-medium">{r.period_label.replaceAll('_', ' ')}</span>
                {r.forecast_derived && <Badge variant="info">Forecast derived: {r.forecast_label}</Badge>}
                {views.length > 1 && (
                  <div className="flex gap-1 rounded-md border border-border p-0.5" role="radiogroup" aria-label="Pro-rata basis">
                    {views.map((v) => (
                      <button
                        key={v.basis}
                        type="button"
                        role="radio"
                        aria-checked={v.basis === view.basis}
                        onClick={() => setBasis(v.basis)}
                        className={cn('rounded px-2 py-1 text-xs cursor-pointer', v.basis === view.basis ? 'bg-muted font-medium' : 'text-muted-foreground hover:text-foreground')}
                      >
                        {v.basis_label} {fmtPct(v.factor)}
                      </button>
                    ))}
                  </div>
                )}
                <span className="ml-auto text-xs text-muted-foreground">
                  {unit} · Forecast from {r.forecast_source === 'management' ? 'management projections' : data.baseline ? `valuation v${data.baseline.version_no}` : 'n/a'} · Year end {data.fye}
                </span>
              </div>

              <SummaryTable result={r} view={view} />

              <div className="grid gap-6 lg:grid-cols-2">
                <Card className="px-4"><TrendChart result={r} metric="revenue" title="Revenue" unit={unit} /></Card>
                <Card className="px-4"><TrendChart result={r} metric="ebitda" title="EBITDA" unit={unit} /></Card>
              </div>

              <StreamTable result={r} />

              <div className="grid gap-6 lg:grid-cols-2">
                <Achievability result={r} />
                <ValuationImpact data={data} companyId={id} onRun={setDialog} />
              </div>

              <Commentary key={`${r.fiscal_year}-${r.period_label}`} companyId={id} data={data} onWritten={load} />

              <Card className="gap-2 px-4">
                <h2 className="text-sm font-medium">How it was calculated</h2>
                <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                  {r.notes.map((n) => <li key={n}>{n}</li>)}
                  {r.one_offs.map((o, i) => <li key={i}>One-off, {o.line.replaceAll('_', ' ')}: {fmtNumber(o.amount)}{o.note ? ` (${o.note})` : ''}</li>)}
                  {(r.balance.nwc != null || r.balance.net_debt != null) && (
                    <li>
                      Balance sheet, for information only:{' '}
                      {[r.balance.nwc != null && `working capital ${fmtNumber(r.balance.nwc)}`, r.balance.net_debt != null && `net debt ${fmtNumber(r.balance.net_debt)}`].filter(Boolean).join(', ')}.
                    </li>
                  )}
                </ul>
              </Card>
            </>
          )}
          {data.mapping.length > 0 && (
            <Card className="gap-2 px-4">
              <h2 className="text-sm font-medium">What each model year covers</h2>
              <ul className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
                {data.mapping.map((m) => (
                  <li key={m.y}>
                    <span className="font-mono font-medium">Y{m.y}</span> {fmtDate(m.from)} to {fmtDate(m.to)}
                    <span className="text-muted-foreground"> · {m.fiscal_years.map((f) => (f.months === 12 ? `FY${f.fiscal_year}` : `${f.months}M of FY${f.fiscal_year}`)).join(' + ')}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      {dialog === 'add' && <LatestFinancialsDialog companyId={id} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); setYear(null); load(); }} />}
      {(dialog === 'roll-forward' || dialog === 'rebase') && (
        <ActualsRunDialog kind={dialog} companyId={id} onClose={() => setDialog(null)} onDone={() => { setDialog(null); load(); }} />
      )}
      {dialog === 'settings' && data && (
        <SettingsDialog companyId={id} data={data} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); setBasis(null); load(); }} />
      )}
    </div>
  );
}

function NotProrated() {
  return <span className="whitespace-nowrap font-sans text-xs font-normal text-muted-foreground" title="Negative figures are shown as reported and not pro-rated">Not pro-rated</span>;
}

function SummaryTable({ result: r, view }: { result: TrackResult; view: BasisView }) {
  const fx = view.rows.some((x) => x.fx_effect);
  return (
    <Card className="gap-0 overflow-x-auto py-0">
      <table className="w-full min-w-[64rem] text-sm">
        <thead>
          <tr className="border-b border-border/60">
            <th className={cn(TH, 'text-left')}>Line item</th>
            <th className={TH}>FY{r.fiscal_year} forecast</th>
            <th className={TH}>Forecast for {r.is_annual ? 'the year' : `${r.months_covered}M`}</th>
            <th className={TH}>Actual</th>
            <th className={TH}>Variance</th>
            <th className={TH}>Variance %</th>
            <th className={TH}>Annualised</th>
            <th className={TH}>LTM</th>
            {fx && <th className={TH} title="How much of the actual comes from the period's own rate differing from the valuation's">FX effect</th>}
            <th className={cn(TH, 'text-left')}>Status</th>
          </tr>
        </thead>
        <tbody>
          {view.rows.map((x) => (
            <tr key={x.key} className={cn('border-t border-border/30', ['gross_profit', 'ebitda', 'ebit', 'net_income'].includes(x.key) && 'font-medium')}>
              <td className="px-3 py-2">
                {x.label}
                {x.derived && <span className="ml-1.5 text-xs font-normal text-muted-foreground" title="Calculated from the other lines">derived</span>}
              </td>
              <td className={TD}>{fmtNumber(x.forecast)}</td>
              <td className={TD} title={x.factor != null ? `${fmtPct(x.factor)} of the year` : undefined}>{x.forecast_not_prorated ? <NotProrated /> : fmtNumber(x.prorated)}</td>
              <td className={TD}>{fmtNumber(x.actual)}</td>
              <td className={cn(TD, tone(x.favourable))}>{fmtNumber(x.variance)}</td>
              <td className={cn(TD, tone(x.favourable))}>{fmtPct(x.variance_pct, 1, true)}</td>
              <td className={TD}>{x.actual_not_prorated ? <NotProrated /> : fmtNumber(x.annualised)}</td>
              <td className={TD}>{fmtNumber(x.ltm)}</td>
              {fx && <td className={TD}>{fmtNumber(x.fx_effect)}</td>}
              <td className="px-3 py-2"><StatusBadge status={x.status} /></td>
            </tr>
          ))}
          {view.ratios.map((x) => (
            <tr key={x.key} className="border-t border-border/30">
              <td className="px-3 py-2">{x.label}</td>
              <td className={TD}>{fmtPct(x.forecast)}</td>
              <td className={TD}>{fmtPct(x.prorated)}</td>
              <td className={TD}>{fmtPct(x.actual)}</td>
              <td className={cn(TD, tone(x.favourable))}>{x.difference == null ? '—' : `${x.difference > 0 ? '+' : ''}${(x.difference * 100).toFixed(1)} pts`}</td>
              <td className={TD}>—</td>
              <td className={TD}>—</td>
              <td className={TD}>{fmtPct(x.ltm)}</td>
              {fx && <td className={TD}>—</td>}
              <td />
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function StreamTable({ result: r }: { result: TrackResult }) {
  if (r.streams.length === 0) return null;
  return (
    <Card className="gap-0 overflow-x-auto py-0">
      <table className="w-full min-w-[48rem] text-sm">
        <thead>
          <tr className="border-b border-border/60">
            <th className={cn(TH, 'text-left')}>Revenue by stream ({r.basis_label})</th>
            <th className={TH}>FY{r.fiscal_year} forecast</th>
            <th className={TH}>Forecast for the period</th>
            <th className={TH}>Actual</th>
            <th className={TH}>Variance %</th>
            <th className={TH}>Annualised</th>
            <th className={cn(TH, 'text-left')}>Status</th>
          </tr>
        </thead>
        <tbody>
          {r.streams.map((s) => (
            <tr key={s.name} className="border-t border-border/30">
              <td className="px-3 py-2">{s.name}</td>
              <td className={TD}>{fmtNumber(s.forecast)}</td>
              <td className={TD}>{fmtNumber(s.prorated)}</td>
              <td className={TD}>{fmtNumber(s.actual)}</td>
              <td className={cn(TD, tone(s.favourable))}>{fmtPct(s.variance_pct, 1, true)}</td>
              <td className={TD}>{fmtNumber(s.annualised)}</td>
              <td className="px-3 py-2"><StatusBadge status={s.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function Achievability({ result: r }: { result: TrackResult }) {
  const rows = ([['Revenue', r.run_rate.revenue], ['EBITDA', r.run_rate.ebitda]] as [string, RunRate | null][]).filter(([, v]) => v);
  return (
    <Card className="gap-3 px-4">
      <h2 className="text-sm font-medium">Can the FY{r.fiscal_year} forecast still be reached?</h2>
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th />
            <th className={TH}>So far, per month</th>
            <th className={TH}>Needed, per month</th>
            <th className={TH}>Annualised vs forecast</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, v]) => (
            <tr key={label} className="border-t border-border/30">
              <td className="py-2">{label}</td>
              <td className={TD}>{fmtNumber(v!.achieved_per_month)}</td>
              <td className={TD}>{fmtNumber(v!.required_per_month)}</td>
              <td className={TD}>{fmtPct(v!.annualised_pct_of_forecast, 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!!rows[0]?.[1]?.months_left && <p className="text-xs text-muted-foreground">{rows[0][1].months_left} months of the year remain.</p>}
    </Card>
  );
}

function ValuationImpact({ data, companyId, onRun }: { data: Tracking; companyId: string; onRun: (k: 'roll-forward' | 'rebase') => void }) {
  const { baseline: b, current: c, result: r } = data;
  if (!b || !c) {
    return (
      <Card className="px-4 text-sm text-muted-foreground">
        <p>There is no valuation yet. <Link href={`/companies/${companyId}/valuation`} className="cursor-pointer text-primary hover:underline">Generate one</Link> to compare against its forecast.</p>
      </Card>
    );
  }
  const rolled = c.roll_forward;
  return (
    <Card className="gap-3 px-4">
      <h2 className="text-sm font-medium">Effect on the valuation</h2>
      {rolled ? (
        <p className="text-sm">
          The current version (v{c.version_no}) is rolled forward with {rolled.label.replaceAll('_', ' ')} actuals: enterprise value {fmtMoney(b.ev)} → {fmtMoney(c.ev, data.currency, data.unit)}.
          Restore v{b.version_no} in <Link href={`/companies/${companyId}/valuation/versions`} className="cursor-pointer text-primary hover:underline">Versions</Link> to go back.
        </p>
      ) : (
        <p className="text-sm">
          None. Enterprise value stays {fmtMoney(c.ev, data.currency, data.unit)} and equity value {fmtMoney(c.equity_value, data.currency, data.unit)} (v{c.version_no}).
        </p>
      )}
      {!b.same_model_as_current && (
        <p className="text-xs text-amber-800 dark:text-amber-400">
          Actuals are compared with v{b.version_no}, but the current valuation is v{c.version_no}. Change the baseline in Settings to compare with it.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => onRun('roll-forward')} disabled={!b.same_model_as_current || !r?.has_model_forecast} className="cursor-pointer">Roll forward with actuals</Button>
        <Button variant="outline" size="sm" onClick={() => onRun('rebase')} disabled={!b.same_model_as_current} className="cursor-pointer">Re-base valuation to latest actuals</Button>
      </div>
      <p className="text-xs text-muted-foreground">Both show the full effect first and only run after you confirm.</p>
    </Card>
  );
}

function Commentary({ companyId, data, onWritten }: { companyId: string; data: Tracking; onWritten: () => void }) {
  const [busy, setBusy] = useState(false);
  const bullets = data.ai_commentary ?? data.commentary ?? [];
  const write = async () => {
    setBusy(true);
    try {
      await apiFetch(`/companies/${companyId}/financials/actual-vs-forecast/commentary`, { method: 'POST', body: JSON.stringify({ fiscal_year: data.result?.fiscal_year }) });
      onWritten();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Commentary failed');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="gap-3 px-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">Commentary</h2>
        <Button size="xs" variant="outline" onClick={write} disabled={busy} className="cursor-pointer">
          {busy ? <Loader2 className="animate-spin" /> : <Sparkles />} {data.ai_commentary ? 'Rewrite with AI' : 'Write with AI'}
        </Button>
      </div>
      <ul className="list-disc space-y-1.5 pl-4 text-sm">
        {bullets.map((b) => <li key={b}>{b}</li>)}
      </ul>
      {data.ai_commentary && <p className="text-xs text-muted-foreground">Written by AI from the figures on this page. Bullets with any other number are discarded.</p>}
    </Card>
  );
}

function SettingsDialog({ companyId, data, onClose, onSaved }: { companyId: string; data: Tracking; onClose: () => void; onSaved: () => void }) {
  const s = data.settings;
  const pct = (v: number) => String(Number((v * 100).toFixed(4)));
  const [basis, setBasis] = useState<TrackingSettings['pro_rata_basis']>(s.pro_rata_basis);
  const [shares, setShares] = useState<Record<string, string>>(() =>
    Object.fromEntries(['Q1', 'H1', '9M', ...Object.keys(s.manual_seasonality ?? {})].map((k) => [k, s.manual_seasonality?.[k] != null ? pct(s.manual_seasonality[k]) : ''])),
  );
  const [onTrack, setOnTrack] = useState(pct(s.variance_bands.on_track));
  const [watch, setWatch] = useState(pct(s.variance_bands.watch));
  const [limit, setLimit] = useState(pct(s.ev_change_limit));
  const [source, setSource] = useState(s.forecast_source);
  const [inReport, setInReport] = useState(s.include_in_report);
  const [useCurrent, setUseCurrent] = useState(false);
  const [saving, setSaving] = useState(false);
  const canMoveBaseline = !!data.baseline && !!data.current && !data.baseline.same_model_as_current;

  const save = async () => {
    const all = [onTrack, watch, limit, ...Object.values(shares).filter((v) => v.trim())];
    if (all.some((v) => !v.trim() || !Number.isFinite(Number(v)))) {
      toast.error('Enter percentages as numbers');
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/companies/${companyId}/financials/tracking-settings`, {
        method: 'PATCH',
        body: JSON.stringify({
          pro_rata_basis: basis,
          manual_seasonality: Object.fromEntries(Object.entries(shares).filter(([, v]) => v.trim()).map(([k, v]) => [k, Number(v) / 100])),
          variance_bands: { on_track: Number(onTrack) / 100, watch: Number(watch) / 100 },
          ev_change_limit: Number(limit) / 100,
          forecast_source: source,
          include_in_report: inReport,
          ...(useCurrent ? { baseline_version: 'current' } : {}),
        }),
      });
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const percent = (id: string, label: string, value: string, set: (v: string) => void) => (
    <div key={id} className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => set(e.target.value)} inputMode="decimal" />
    </div>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Tracking settings</DialogTitle>
          <DialogDescription>These change how actuals are compared. They never change the valuation.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ts-basis">Pro-rata basis</Label>
            <NativeSelect id="ts-basis" value={basis} onChange={(e) => setBasis(e.target.value as TrackingSettings['pro_rata_basis'])}>
              <option value="seasonal_prior_year">Seasonal: last year&apos;s share</option>
              <option value="time">Time: months / 12</option>
              <option value="manual">Manual shares</option>
            </NativeSelect>
          </div>
          {basis === 'manual' && <div className="grid grid-cols-3 gap-3">{Object.keys(shares).map((k) => percent(`ts-${k}`, `${k} share %`, shares[k], (v) => setShares((x) => ({ ...x, [k]: v }))))}</div>}
          <div className="grid grid-cols-3 gap-3">
            {percent('ts-on', 'On track within %', onTrack, setOnTrack)}
            {percent('ts-watch', 'Watch within %', watch, setWatch)}
            {percent('ts-limit', 'EV change limit %', limit, setLimit)}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ts-source">Compare with</Label>
            <NativeSelect id="ts-source" value={source} onChange={(e) => setSource(e.target.value as TrackingSettings['forecast_source'])}>
              <option value="model">The valuation&apos;s forecast</option>
              <option value="management">Management projections, where held</option>
            </NativeSelect>
          </div>
          {canMoveBaseline && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={useCurrent} onChange={(e) => setUseCurrent(e.target.checked)} className="cursor-pointer" />
              Compare with the current version (v{data.current!.version_no}) instead of v{data.baseline!.version_no}
            </label>
          )}
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={inReport} onChange={(e) => setInReport(e.target.checked)} className="cursor-pointer" />
            Add &ldquo;Performance since the valuation date&rdquo; to new reports
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving} className="cursor-pointer">Cancel</Button>
          <Button onClick={save} disabled={saving} className="cursor-pointer">{saving && <Loader2 className="animate-spin" />} Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
