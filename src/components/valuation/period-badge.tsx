import { Badge } from '@/components/ui/badge';
import { BASIS_NAMES } from '@/lib/actuals';

/** What kind of column a period is: Forecast, Audited, or Interim · 6M · Management. */
export function PeriodBadge({
  periodType,
  months,
  basis,
  role,
}: {
  periodType: string;
  months: number | null;
  basis: string | null;
  role: string;
}) {
  if (role === 'forecast') return <Badge variant="info">Forecast</Badge>;
  const name = basis ? BASIS_NAMES[basis] : null;
  if (periodType === 'interim') {
    return <Badge variant="warning">{['Interim', months ? `${months}M` : null, name].filter(Boolean).join(' · ')}</Badge>;
  }
  return <Badge variant={basis === 'audited' ? 'success' : 'neutral'}>{name ?? 'Annual'}</Badge>;
}
