'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Loader2, Plus, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, apiJson } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { PeriodType, Tracking } from '@/lib/actuals';
import { fmtNumber, fmtPct } from '@/lib/valuation-format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface FigureDraft {
  value: string;
  source_document_id?: string;
  source_page?: string | null;
  review_note?: string | null;
}

interface OneOffDraft {
  line: string;
  amount: string;
  note: string;
}

interface CheckResult {
  errors: string[];
  warnings: string[];
  derived: {
    label: string;
    fiscal_year: number;
    period_start: string;
    period_end: string;
    months_covered: number;
    cumulative: boolean;
    factors: { basis: string; label: string; factor: number; used: boolean; reason: string | null }[];
  } | null;
  converted: { line_item: string; value: number | null }[];
  one_off_suggestions?: { line: string; amount: number; note: string }[];
  model_units?: { currency: string | null; unit: string | null } | null;
  valuation_rate?: number | null;
}

interface Prefill {
  status: string;
  error: string | null;
  filename: string;
  currency: string | null;
  unit: string | null;
  basis: string | null;
  figures: { line_item: string; label: string; value: number; source_page: string | null; review_note: string | null }[];
  other_periods: string[];
}

const PROFIT_LINES: [string, string][] = [
  ['revenue', 'Revenue'],
  ['cogs', 'Cost of sales'],
  ['gross_profit', 'Gross profit'],
  ['opex_total', 'Operating expenses'],
  ['ebitda', 'EBITDA'],
  ['da', 'Depreciation & amortisation'],
  ['ebit', 'EBIT'],
  ['profit_before_tax', 'Profit before tax'],
  ['tax_expense', 'Tax'],
  ['net_income', 'Net profit'],
  ['capex', 'Capital expenditure'],
];
const BALANCE_LINES: [string, string][] = [
  ['cash', 'Cash'],
  ['accounts_receivable', 'Accounts receivable'],
  ['inventory', 'Inventory'],
  ['accounts_payable', 'Accounts payable'],
  ['short_term_debt', 'Short-term debt'],
  ['long_term_debt', 'Long-term debt'],
];
const ONE_OFF_LINES: [string, string][] = [
  ['revenue', 'Revenue'],
  ['cogs', 'Cost of sales'],
  ['opex_total', 'Operating expenses'],
  ['other_income', 'Other income / (expense)'],
  ['interest_expense', 'Finance costs'],
  ['tax_expense', 'Tax'],
];
const KNOWN = new Set([...PROFIT_LINES, ...BALANCE_LINES].map(([k]) => k));

function num(s: string): number | null {
  const t = s.replace(/,/g, '').trim();
  if (!t) return null;
  const n = Number(/^\(.*\)$/.test(t) ? `-${t.slice(1, -1)}` : t);
  return Number.isFinite(n) ? n : NaN;
}

export function LatestFinancialsDialog({ companyId, onClose, onSaved }: { companyId: string; onClose: () => void; onSaved: () => void }) {
  const [type, setType] = useState<PeriodType | null>(null);
  const [end, setEnd] = useState('');
  const [start, setStart] = useState('');
  const [months, setMonths] = useState('');
  const [basis, setBasis] = useState('');
  const [currency, setCurrency] = useState('');
  const [unit, setUnit] = useState("'000");
  const [fx, setFx] = useState('');
  const [figures, setFigures] = useState<Record<string, FigureDraft>>({});
  const [extraLabels, setExtraLabels] = useState<Record<string, string>>({});
  const [streams, setStreams] = useState<{ name: string; revenue: string }[]>([]);
  const [oneOffs, setOneOffs] = useState<OneOffDraft[]>([]);
  const [lock, setLock] = useState(true);
  const [confirmed, setConfirmed] = useState('');
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    apiJson<Tracking>(`/companies/${companyId}/financials/actual-vs-forecast`)
      .then((t) => {
        if (!alive.current) return;
        setStreams((s) => (s.length ? s : t.stream_names.map((name) => ({ name, revenue: '' }))));
        setCurrency((c) => c || (t.currency ?? ''));
        if (t.unit) setUnit(t.unit);
      })
      .catch(() => {});
    return () => {
      alive.current = false;
    };
  }, [companyId]);

  const bad = [
    ...Object.values(figures).map((f) => f.value),
    ...streams.map((s) => s.revenue),
    ...oneOffs.map((o) => o.amount),
    fx,
    months,
  ].some((v) => Number.isNaN(num(v)));

  const payload = useMemo(
    () =>
      JSON.stringify({
        period_type: type,
        period_end: end || null,
        period_start: start || null,
        months_covered: num(months) || (months.trim() ? 0 : null),
        basis: basis || null,
        currency: currency.trim() || null,
        unit: unit || null,
        fx_to_model: num(fx) || null,
        figures: Object.entries(figures)
          .filter(([, f]) => f.value.trim())
          .map(([line_item, f]) => ({
            line_item,
            value: num(f.value),
            source_document_id: f.source_document_id ?? null,
            source_page: f.source_page ?? null,
          })),
        segments: streams.filter((s) => s.name.trim() && s.revenue.trim()).map((s) => ({ name: s.name.trim(), revenue: num(s.revenue) })),
        one_off_items: oneOffs.filter((o) => o.amount.trim()).map((o) => ({ line: o.line, amount: num(o.amount), note: o.note })),
      }),
    [type, end, start, months, basis, currency, unit, fx, figures, streams, oneOffs],
  );

  useEffect(() => {
    if (!type || !end || bad) return;
    let current = true;
    const t = setTimeout(() => {
      apiJson<CheckResult>(`/companies/${companyId}/financials/latest/check`, { method: 'POST', body: payload })
        .then((r) => current && setCheck(r))
        .catch(() => current && setCheck(null));
    }, 350);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [companyId, type, end, bad, payload]);

  const live = type && end ? check : null;
  const d = live?.derived;
  const used = d?.factors.find((f) => f.used);
  const warnings = live?.warnings ?? [];
  // Confirmation belongs to these exact warnings; a new one must be confirmed again.
  const warningKey = warnings.join('\n');
  const monthsValue = months || (d ? String(d.months_covered) : '');
  const hasFigure = Object.values(figures).some((f) => f.value.trim());
  const ready = !!type && !!end && !!basis && !!monthsValue && !!d && !bad && hasFigure && live!.errors.length === 0 && (!warnings.length || confirmed === warningKey);
  const needsRate = !!currency && !!live?.model_units?.currency && live.valuation_rate == null;
  const foreign = !!live?.model_units?.currency && !!currency && currency.trim().toUpperCase() !== live.model_units.currency;

  const setFigure = (key: string, value: string) => setFigures((f) => ({ ...f, [key]: { ...f[key], value } }));

  const upload = async (file: File) => {
    if (!d) return;
    const label = d.label;
    setReading('Uploading…');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('category', 'management_accounts');
      form.append('target_period', label);
      const doc = await (await apiFetch(`/companies/${companyId}/documents/upload`, { method: 'POST', body: form })).json();
      if (alive.current) setReading('Reading figures…');
      for (let i = 0; i < 120 && alive.current; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const p = await apiJson<Prefill>(
          `/companies/${companyId}/financials/latest/prefill?document_id=${doc.id}&label=${encodeURIComponent(label)}`,
        );
        if (!alive.current) return;
        if (p.status === 'failed') throw new Error(p.error || 'The document could not be read');
        if (p.status !== 'completed') continue;
        if (p.figures.length === 0) {
          toast.warning(
            p.other_periods.length ? `No ${label} figures found. The document shows ${p.other_periods.join(', ')}.` : `No ${label} figures found. Type them in.`,
          );
          return;
        }
        setFigures((f) => ({
          ...f,
          ...Object.fromEntries(
            p.figures.map((x) => [
              x.line_item,
              { value: String(x.value), source_document_id: doc.id, source_page: x.source_page, review_note: x.review_note },
            ]),
          ),
        }));
        setExtraLabels((l) => ({ ...l, ...Object.fromEntries(p.figures.filter((x) => !KNOWN.has(x.line_item)).map((x) => [x.line_item, x.label])) }));
        if (p.currency) setCurrency(p.currency);
        if (p.unit) setUnit(p.unit);
        if (p.basis) setBasis((b) => b || p.basis!);
        toast.success(`${p.figures.length} figures read from ${p.filename}. Check them before saving.`);
        return;
      }
      if (alive.current) toast.warning('Still reading the document. The figures will appear on the grid when it finishes.');
    } catch (e) {
      if (alive.current) toast.error(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      if (alive.current) setReading(null);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const r = await apiJson<{ label: string; locked: boolean }>(`/companies/${companyId}/financials/latest`, {
        method: 'POST',
        body: JSON.stringify({
          ...JSON.parse(payload),
          months_covered: num(monthsValue),
          lock,
          confirm_warnings: warnings.length > 0,
        }),
      });
      toast.success(`${r.label} saved${r.locked ? ' and locked' : ''}. The valuation is unchanged.`);
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const suggestions = (live?.one_off_suggestions ?? []).filter((s) => !oneOffs.some((o) => o.line === s.line));

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Add latest financials</DialogTitle>
          <DialogDescription>
            Saved next to the existing periods to compare with the forecast. Other periods, locks and the current valuation stay as they are.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Period type (required)</Label>
              <div className="grid grid-cols-2 gap-1 rounded-md border border-input p-0.5" role="radiogroup" aria-label="Period type">
                {(['interim', 'annual'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={type === t}
                    onClick={() => {
                      setType(t);
                      setMonths('');
                    }}
                    className={cn(
                      'h-6.5 rounded text-sm cursor-pointer',
                      type === t ? 'bg-primary font-medium text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {t === 'interim' ? 'Interim' : 'Annual'}
                  </button>
                ))}
              </div>
            </div>
            <Field label="Period end" id="lf-end">
              <Input id="lf-end" type="date" value={end} onChange={(e) => { setEnd(e.target.value); setMonths(''); }} />
            </Field>
            <Field label="Period start" id="lf-start">
              <Input id="lf-start" type="date" value={start || d?.period_start || ''} onChange={(e) => { setStart(e.target.value); setMonths(''); }} />
            </Field>
          </div>

          {d && (
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-md bg-muted/40 px-3 py-2.5 text-xs">
              <Fact label="Period code" value={d.label} />
              <Fact label="Fiscal year" value={`FY${d.fiscal_year}`} />
              <div className="space-y-1">
                <Label htmlFor="lf-months" className="text-xs font-normal text-muted-foreground">Months covered</Label>
                <Input id="lf-months" value={monthsValue} onChange={(e) => setMonths(e.target.value)} inputMode="numeric" className="h-6 w-14 px-1.5 text-xs" />
              </div>
              <Fact label="Cumulative" value={d.cumulative ? 'Year to date' : 'This period only'} />
              {used && (
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-muted-foreground">Pro-rata factor</p>
                  <p className="mt-0.5">
                    <span className="font-mono font-medium">{fmtPct(used.factor)}</span> {used.label}
                    {d.factors.filter((f) => !f.used).map((f) => (
                      <span key={f.basis} className="text-muted-foreground"> · {fmtPct(f.factor)} {f.label}</span>
                    ))}
                  </p>
                  {used.reason && <p className="mt-0.5 text-amber-700 dark:text-amber-400">{used.reason}</p>}
                </div>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Basis (required)" id="lf-basis">
              <NativeSelect id="lf-basis" value={basis} onChange={(e) => setBasis(e.target.value)}>
                <option value="">Choose…</option>
                <option value="management_accounts">Management accounts</option>
                <option value="reviewed">Reviewed</option>
                <option value="audited">Audited</option>
              </NativeSelect>
            </Field>
            <Field label="Currency" id="lf-currency">
              <Input id="lf-currency" value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} placeholder="USD" maxLength={8} />
            </Field>
            <Field label="Unit" id="lf-unit">
              <NativeSelect id="lf-unit" value={unit} onChange={(e) => setUnit(e.target.value)}>
                {!["units", "'000", 'million'].includes(unit) && <option value={unit}>{unit}</option>}
                <option value="units">Units</option>
                <option value="'000">Thousands (&apos;000)</option>
                <option value="million">Millions</option>
              </NativeSelect>
            </Field>
            <Field label={foreign ? `FX: ${live!.model_units!.currency} per 1 ${currency}${needsRate ? ' (required)' : ''}` : 'FX rate'} id="lf-fx">
              <Input
                id="lf-fx"
                value={fx}
                onChange={(e) => setFx(e.target.value)}
                disabled={!foreign}
                placeholder={foreign && live?.valuation_rate ? `Valuation rate ${live.valuation_rate.toPrecision(5)}` : foreign ? '' : 'Same currency'}
                inputMode="decimal"
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-md border border-dashed border-border px-3 py-2.5">
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={!d || !!reading} className="cursor-pointer">
              {reading ? <Loader2 className="animate-spin" /> : <Upload />} {reading ?? 'Upload management accounts'}
            </Button>
            <p className="min-w-0 flex-1 text-xs text-muted-foreground">
              {d ? `Figures for ${d.label} are filled in below with their page, for you to confirm.` : 'Choose the type and end date first, then upload a file to fill the figures in, or type them.'}
            </p>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) upload(f);
              }}
            />
          </div>

          <FigureGrid title="Profit and loss" lines={[...PROFIT_LINES, ...Object.entries(extraLabels)]} figures={figures} onChange={setFigure} converted={foreign || unit !== live?.model_units?.unit ? live?.converted : undefined} units={live?.model_units} />

          <Section title="Revenue by stream" action={<AddButton onClick={() => setStreams((s) => [...s, { name: '', revenue: '' }])}>Add stream</AddButton>}>
            {streams.length === 0 && <p className="text-xs text-muted-foreground">Optional.</p>}
            {streams.map((s, i) => (
              <div key={i} className="grid grid-cols-[1fr_10rem_auto] gap-2">
                <Input aria-label="Stream name" value={s.name} onChange={(e) => setStreams((x) => x.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} placeholder="Stream name" />
                <Input aria-label={`${s.name || 'Stream'} revenue`} value={s.revenue} onChange={(e) => setStreams((x) => x.map((y, j) => (j === i ? { ...y, revenue: e.target.value } : y)))} className="text-right font-mono" inputMode="decimal" />
                <RemoveButton onClick={() => setStreams((x) => x.filter((_, j) => j !== i))} />
              </div>
            ))}
          </Section>

          <Section title="One-off items" action={<AddButton onClick={() => setOneOffs((o) => [...o, { line: 'opex_total', amount: '', note: '' }])}>Add item</AddButton>}>
            <p className="text-xs text-muted-foreground">
              Not repeated when the period is annualised. Enter a cost on a cost line as a positive number.
            </p>
            {suggestions.map((s) => (
              <div key={s.line} className="flex flex-wrap items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 text-amber-700 dark:text-amber-400">{s.note} ({fmtNumber(s.amount)})</span>
                <Button size="xs" variant="outline" className="cursor-pointer" onClick={() => setOneOffs((o) => [...o, { line: s.line, amount: String(s.amount), note: s.note }])}>
                  Mark as one-off
                </Button>
              </div>
            ))}
            {oneOffs.map((o, i) => {
              const set = (patch: Partial<OneOffDraft>) => setOneOffs((x) => x.map((y, j) => (j === i ? { ...y, ...patch } : y)));
              return (
                <div key={i} className="grid grid-cols-[11rem_8rem_1fr_auto] gap-2">
                  <NativeSelect aria-label="Line" value={o.line} onChange={(e) => set({ line: e.target.value })}>
                    {!ONE_OFF_LINES.some(([k]) => k === o.line) && <option value={o.line}>{o.line.replaceAll('_', ' ')}</option>}
                    {ONE_OFF_LINES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </NativeSelect>
                  <Input aria-label="Amount" value={o.amount} onChange={(e) => set({ amount: e.target.value })} className="text-right font-mono" inputMode="decimal" />
                  <Input aria-label="Note" value={o.note} onChange={(e) => set({ note: e.target.value })} placeholder="What it is" />
                  <RemoveButton onClick={() => setOneOffs((x) => x.filter((_, j) => j !== i))} />
                </div>
              );
            })}
          </Section>

          <FigureGrid title="Balance sheet at period end (information only)" lines={BALANCE_LINES} figures={figures} onChange={setFigure} />

          <label className="flex w-fit items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} className="cursor-pointer" />
            Lock this period after saving
          </label>

          {bad && <Alert tone="error" lines={['Some amounts are not numbers.']} />}
          {live && live.errors.length > 0 && hasFigure && <Alert tone="error" lines={live.errors} />}
          {live && live.errors.length > 0 && !hasFigure && !d && <Alert tone="error" lines={live.errors} />}
          {warnings.length > 0 && (
            <div className="space-y-2">
              <Alert tone="warning" lines={warnings} />
              <label className="flex w-fit items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={confirmed === warningKey} onChange={(e) => setConfirmed(e.target.checked ? warningKey : '')} className="cursor-pointer" />
                I&apos;ve checked these and the figures are right
              </label>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving} className="cursor-pointer">Cancel</Button>
          <Button onClick={save} disabled={!ready || saving || !!reading} className="cursor-pointer">
            {saving && <Loader2 className="animate-spin" />} Save {d?.label ?? ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-medium">{value}</p>
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button size="xs" variant="ghost" onClick={onClick} className="cursor-pointer">
      <Plus /> {children}
    </Button>
  );
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <Button size="icon" variant="ghost" onClick={onClick} aria-label="Remove" className="cursor-pointer">
      <X />
    </Button>
  );
}

function Alert({ tone, lines }: { tone: 'error' | 'warning'; lines: string[] }) {
  return (
    <div
      className={cn(
        'flex gap-2 rounded-md px-3 py-2 text-xs',
        tone === 'error' ? 'bg-red-500/10 text-red-700 dark:text-red-400' : 'bg-amber-500/10 text-amber-800 dark:text-amber-400',
      )}
    >
      <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
      <ul className="space-y-1">
        {lines.map((l) => <li key={l}>{l}</li>)}
      </ul>
    </div>
  );
}

function FigureGrid({
  title,
  lines,
  figures,
  onChange,
  converted,
  units,
}: {
  title: string;
  lines: [string, string][];
  figures: Record<string, FigureDraft>;
  onChange: (key: string, value: string) => void;
  converted?: { line_item: string; value: number | null }[];
  units?: { currency: string | null; unit: string | null } | null;
}) {
  return (
    <Section title={title}>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {lines.map(([key, label]) => {
          const f = figures[key];
          const conv = converted?.find((c) => c.line_item === key)?.value;
          return (
            <div key={key}>
              <div className="grid grid-cols-[1fr_9rem] items-center gap-2">
                <Label htmlFor={`lf-${key}`} className="font-normal">{label}</Label>
                <Input id={`lf-${key}`} value={f?.value ?? ''} onChange={(e) => onChange(key, e.target.value)} className="text-right font-mono" inputMode="decimal" />
              </div>
              {(f?.source_page || f?.review_note || conv != null) && (
                <p className="mt-0.5 text-right text-xs text-muted-foreground">
                  {f?.source_page && <>{/^\d+$/.test(f.source_page) ? `p. ${f.source_page}` : f.source_page} </>}
                  {conv != null && <>= {[units?.currency, fmtNumber(conv), units?.unit].filter(Boolean).join(' ')} </>}
                  {f?.review_note && <span className="text-orange-700 dark:text-orange-400">{f.review_note}</span>}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}
