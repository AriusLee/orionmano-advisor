import { Badge } from '@/components/ui/badge';
import { STATUS } from '@/lib/actuals';

export function StatusBadge({ status }: { status: string | null }) {
  const s = status ? STATUS[status] : null;
  return s ? <Badge variant={s.variant}>{s.label}</Badge> : <span className="text-muted-foreground">—</span>;
}
