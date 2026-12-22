'use client';

import { useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiJson } from '@/lib/api';
import { fmtMoney, fmtPct } from '@/lib/valuation-format';
import { Button } from '@/components/ui/button';

export interface PendingVersion {
  version_id: string;
  version_no: number;
  previous_version_no: number;
  ev_before: number | null;
  ev_after: number | null;
  change_pct: number | null;
  currency: string | null;
  unit: string | null;
}

/** A regenerated version held back because EV moved past the limit. */
export function PendingVersionNotice({ companyId, pending, onDecided }: { companyId: string; pending: PendingVersion; onDecided: () => void }) {
  const [busy, setBusy] = useState(false);
  const decide = async (accept: boolean) => {
    setBusy(true);
    try {
      await apiJson(`/companies/${companyId}/valuation/versions/${pending.version_id}/decide`, { method: 'POST', body: JSON.stringify({ accept }) });
      toast.success(accept ? `v${pending.version_no} is now the current valuation` : `v${pending.previous_version_no} stays current. v${pending.version_no} is kept in Versions.`);
      onDecided();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md bg-red-500/10 px-4 py-3 text-sm ring-1 ring-inset ring-red-500/25">
      <AlertTriangle className="h-4 w-4 shrink-0 text-red-700 dark:text-red-400" />
      <p className="min-w-0 flex-1">
        v{pending.version_no} moves enterprise value by {fmtPct(pending.change_pct, 1, true)} ({fmtMoney(pending.ev_before)} →{' '}
        {fmtMoney(pending.ev_after, pending.currency, pending.unit)}). v{pending.previous_version_no} stays current until you confirm.
      </p>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(false)} className="cursor-pointer">Keep v{pending.previous_version_no}</Button>
      <Button size="sm" disabled={busy} onClick={() => decide(true)} className="cursor-pointer">
        {busy && <Loader2 className="animate-spin" />} Use v{pending.version_no}
      </Button>
    </div>
  );
}
