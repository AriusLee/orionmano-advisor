'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiJson } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { ActualsPreview, RebasePreview, RollForwardPreview } from '@/lib/actuals';
import { changeTone, fmtMoney, fmtNumber, fmtPct } from '@/lib/valuation-format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Kind = 'roll-forward' | 'rebase';

const TEXT: Record<Kind, { title: string; description: string; confirm: string; action: string }> = {
  'roll-forward': {
    title: 'Roll the valuation forward with actuals',
    description:
      'Replaces the forecast for the months the actuals cover with the actual results, and keeps the forecast for the rest. Later years, terminal value, WACC and comparables stay as they are.',
    confirm: 'Create a new current version with these actuals',
    action: 'Roll forward',
  },
  rebase: {
    title: 'Re-base the valuation to the latest actuals',
    description:
      'Moves the valuation date and the base year to the last twelve months. This changes the valuation; growth, margins, WACC and comparables are carried over.',
    confirm: 'I have reviewed the changes and want a new current version',
    action: 'Re-base',
  },
};

/** Preview, confirm and run for the two actions that change the valuation. */
export function ActualsRunDialog({ kind, companyId, onClose, onDone }: { kind: Kind; companyId: string; onClose: () => void; onDone: () => void }) {
  const [preview, setPreview] = useState<RollForwardPreview | RebasePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [date, setDate] = useState('');
  const url = `/companies/${companyId}/valuation/${kind}`;
  const text = TEXT[kind];

  useEffect(() => {
    let current = true;
    apiJson<RollForwardPreview | RebasePreview>(`${url}/preview${kind === 'rebase' && date ? `?valuation_date=${date}` : ''}`)
      .then((p) => {
        if (!current) return;
        setPreview(p);
        setError(null);
      })
      .catch((e) => current && setError(e instanceof Error ? e.message : 'Could not calculate the change'));
    return () => {
      current = false;
    };
  }, [url, kind, date]);

  const mustExplain = kind === 'roll-forward' && !!preview?.exceeds_limit;

  const run = async () => {
    setRunning(true);
    try {
      const r = await apiJson<{ version_no: number }>(url, {
        method: 'POST',
        body: JSON.stringify({ confirm: true, reason: reason.trim() || null, valuation_date: kind === 'rebase' ? date || null : null }),
      });
      toast.success(`v${r.version_no} is now the current valuation. The previous version can be restored from Versions.`);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The run failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !running && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{text.title}</DialogTitle>
          <DialogDescription>{text.description}</DialogDescription>
        </DialogHeader>
        {error ? (
          <p className="rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">{error}</p>
        ) : !preview ? (
          <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="space-y-4">
            {preview.exceeds_limit && (
              <div className="flex gap-2 rounded-md bg-red-500/10 px-3 py-2.5 text-sm text-red-700 dark:text-red-400">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  Enterprise value moves by {fmtPct(preview.delta_ev_pct, 1, true)}, more than the {fmtPct(preview.limit, 0)} limit.
                  {mustExplain && ' A written reason is required.'}
                </p>
              </div>
            )}
            <BeforeAfter p={preview} />
            {'years' in preview && preview.years.length > 0 && (
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-right text-muted-foreground">
                    <th className="py-1 text-left font-medium">Model year</th>
                    <th className="py-1 font-medium">Forecast FCFF</th>
                    <th className="py-1 font-medium">Blended FCFF</th>
                    <th className="py-1 font-medium">Change</th>
                    <th className="py-1 font-medium">Discount factor</th>
                    <th className="py-1 font-medium">Change in EV</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.years.map((y) => (
                    <tr key={y.y} className="border-t border-border/40 text-right font-mono tabular-nums">
                      <td className="py-1.5 text-left font-sans">Y{y.y}</td>
                      <td>{fmtNumber(y.baseline_fcff)}</td>
                      <td>{fmtNumber(y.fcff)}</td>
                      <td>{fmtNumber(y.delta_fcff)}</td>
                      <td>{fmtNumber(y.discount_factor, 4)}</td>
                      <td>{fmtNumber(y.delta_ev)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {'diff' in preview && (
              <>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <p className="max-w-md text-xs text-muted-foreground">Base-year revenue: {preview.formula}</p>
                  <div className="space-y-1.5">
                    <Label htmlFor="rebase-date">Valuation date</Label>
                    <Input id="rebase-date" type="date" value={date || preview.valuation_date} onChange={(e) => { setDate(e.target.value); setConfirmed(false); }} />
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto rounded-md border border-border/60">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-background">
                      <tr className="text-right text-muted-foreground">
                        <th className="px-3 py-1.5 text-left font-medium">Parameter</th>
                        <th className="px-3 py-1.5 font-medium">v{preview.baseline_version_no}</th>
                        <th className="px-3 py-1.5 font-medium">Re-based</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...preview.diff].sort((a, b) => Number(b.changed) - Number(a.changed)).map((d) => (
                        <tr key={d.key} className={cn('border-t border-border/40 text-right font-mono tabular-nums', !d.changed && 'text-muted-foreground')}>
                          <td className="px-3 py-1.5 text-left font-sans">{d.label}</td>
                          <td className="px-3 py-1.5">{d.from}</td>
                          <td className={cn('px-3 py-1.5', d.changed && 'font-semibold')}>{d.changed ? d.to : 'unchanged'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {preview.notes.length > 0 && (
              <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                {preview.notes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="run-reason">Reason{mustExplain ? ' (required)' : ''}</Label>
              <Textarea id="run-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
            </div>
            <label className="flex w-fit items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="cursor-pointer" />
              {text.confirm}
            </label>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={running} className="cursor-pointer">Cancel</Button>
          <Button onClick={run} disabled={!preview || !!error || !confirmed || running || (mustExplain && !reason.trim())} className="cursor-pointer">
            {running && <Loader2 className="animate-spin" />} {text.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BeforeAfter({ p }: { p: ActualsPreview }) {
  const rows = [
    ['Enterprise value', p.ev_before, p.ev_after],
    ['Equity value', p.equity_before, p.equity_after],
  ] as const;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {rows.map(([label, a, b]) => (
        <div key={label} className="rounded-md bg-muted/40 px-3 py-2.5">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 font-mono text-sm tabular-nums">{fmtMoney(a)} → {fmtMoney(b, p.currency, p.unit)}</p>
          <p className={cn('font-mono text-xs', changeTone(a ? (b - a) / Math.abs(a) : null))}>{fmtPct(a ? (b - a) / Math.abs(a) : null, 1, true)}</p>
        </div>
      ))}
    </div>
  );
}
