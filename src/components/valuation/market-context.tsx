'use client';

import { useState } from 'react';
import { Loader2, MessageSquarePlus } from 'lucide-react';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/valuation/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import type { BasisView, Explanation, TrackResult } from '@/lib/actuals';
import { apiFetch } from '@/lib/api';
import { fmtPct } from '@/lib/valuation-format';

interface Item {
  key: string;
  label: string;
  status: string | null;
  variance_pct: number | null;
}

const isBehind = (status: string | null) => status === 'watch' || status === 'off_track';
// Same normalisation as the API's stream keys.
const streamKey = (name: string) => `stream:${name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;

/** Every result behind forecast, with the market data that explains it. */
export function MarketContext({ companyId, result: r, view, onSaved }: { companyId: string; result: TrackResult; view: BasisView; onSaved: () => Promise<void> }) {
  if (!r.explanations) return null;
  const saved = new Map(r.explanations.map((x) => [x.key, x]));
  const items: Item[] = [...view.rows, ...r.streams.map((s) => ({ ...s, key: streamKey(s.name), label: s.name }))]
    // A saved comment stays visible if the result later recovers.
    .filter((x) => isBehind(x.status) || saved.has(x.key));
  if (items.length === 0) return null;

  return (
    <Card className="gap-3 px-4">
      <div>
        <h2 className="text-sm font-medium">Why are results behind forecast?</h2>
        <p className="text-xs text-muted-foreground">Add market data and its source, such as industry growth or peer results, to show whether the cause is external or company-specific.</p>
      </div>
      <ul>
        {items.map((x) => (
          <ContextRow key={`${r.fiscal_year}-${r.period_label}-${x.key}`} companyId={companyId} result={r} item={x} saved={saved.get(x.key)} onSaved={onSaved} />
        ))}
      </ul>
    </Card>
  );
}

function ContextRow({ companyId, result: r, item, saved, onSaved }: { companyId: string; result: TrackResult; item: Item; saved?: Explanation; onSaved: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [source, setSource] = useState('');
  const [cause, setCause] = useState('');
  const [saving, setSaving] = useState(false);
  const fid = `mc-${item.key.replace(/[^a-z0-9]+/g, '-')}`;

  const open = () => {
    setText(saved?.market_data ?? '');
    setSource(saved?.source ?? '');
    setCause(saved?.cause ?? '');
    setEditing(true);
  };

  const save = async (remove = false) => {
    setSaving(true);
    try {
      await apiFetch(`/companies/${companyId}/financials/actual-vs-forecast/explanation`, {
        method: 'PUT',
        body: JSON.stringify({
          fiscal_year: r.fiscal_year,
          period_label: r.period_label,
          key: item.key,
          ...(remove ? {} : { market_data: text, source, cause: cause || null }),
        }),
      });
      await onSaved();
      setEditing(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="space-y-2 border-t border-border/30 py-3 text-sm first:border-t-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{item.label}</span>
        <StatusBadge status={item.status} />
        <span className="font-mono text-xs tabular-nums text-muted-foreground">{fmtPct(item.variance_pct, 1, true)}</span>
        {!editing && saved?.cause_label && <Badge variant="neutral">Cause: {saved.cause_label}</Badge>}
        {!editing && (
          <Button size="xs" variant="outline" onClick={open} aria-label={`${saved ? 'Edit' : 'Add'} comment for ${item.label}`} className="ml-auto cursor-pointer">
            {saved ? 'Edit' : <><MessageSquarePlus /> Add comment</>}
          </Button>
        )}
      </div>
      {!editing && saved && (
        <div className="space-y-1 break-words">
          <p className="whitespace-pre-wrap">{saved.market_data}</p>
          <p className="text-xs text-muted-foreground">Source: {saved.source}</p>
        </div>
      )}
      {editing && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor={`${fid}-text`}>Market data</Label>
            <Textarea id={`${fid}-text`} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} autoFocus placeholder="e.g. Industry revenue grew 2% in the period; listed peers reported falls of 5% to 8%" />
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
            <div className="space-y-1.5">
              <Label htmlFor={`${fid}-source`}>Source</Label>
              <Input id={`${fid}-source`} value={source} onChange={(e) => setSource(e.target.value)} maxLength={1000} placeholder="Publication and date, or a link" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${fid}-cause`}>Cause</Label>
              <NativeSelect id={`${fid}-cause`} value={cause} onChange={(e) => setCause(e.target.value)}>
                <option value="">Not decided</option>
                <option value="external">External</option>
                <option value="company">Company-specific</option>
                <option value="both">Both</option>
              </NativeSelect>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            {saved && <Button size="sm" variant="destructive" onClick={() => save(true)} disabled={saving} className="mr-auto cursor-pointer">Remove</Button>}
            <Button size="sm" variant="outline" onClick={() => setEditing(false)} disabled={saving} className="cursor-pointer">Cancel</Button>
            <Button size="sm" onClick={() => save()} disabled={saving || !text.trim() || !source.trim()} className="cursor-pointer">
              {saving && <Loader2 className="animate-spin" />} Save
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
