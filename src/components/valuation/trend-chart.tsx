'use client';

import { useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import type { TrackResult } from '@/lib/actuals';
import { fmtNumber } from '@/lib/valuation-format';

// Validated for colour-vision deficiency on both card surfaces. Forecast paths
// are dashed as well, so the lines never rely on colour alone.
const COLOR_VARS =
  '[--s-actual:#257de0] [--s-seasonal:#f47230] [--s-straight:#00b894] dark:[--s-actual:#338ced] dark:[--s-seasonal:#e76624] dark:[--s-straight:#00a888]';

/** Cumulative actuals for this year and last, against the two forecast paths. */
export function TrendChart({ result, metric, title, unit }: { result: TrackResult; metric: 'revenue' | 'ebitda'; title: string; unit: string }) {
  const [table, setTable] = useState(false);
  const [prior, now] = result.trend;
  const data = now.points.map((p, i) => ({
    x: `${p.months}M`,
    actual: p[metric],
    prior: prior?.points[i]?.[metric] ?? null,
    seasonal: p[`${metric}_seasonal`],
    straight: p[`${metric}_straight`],
  }));
  const series = [
    { key: 'actual', name: `FY${now.fiscal_year} actual`, color: 'var(--s-actual)', dash: undefined },
    { key: 'prior', name: `FY${prior.fiscal_year} actual`, color: 'var(--muted-foreground)', dash: undefined },
    { key: 'seasonal', name: 'Forecast, seasonal', color: 'var(--s-seasonal)', dash: '6 4' },
    { key: 'straight', name: 'Forecast, straight line', color: 'var(--s-straight)', dash: '2 4' },
  ].filter((s) => data.some((d) => d[s.key as keyof typeof d] != null));
  if (series.length === 0) return null;

  return (
    <figure className={COLOR_VARS}>
      <figcaption className="mb-2 flex items-center justify-between text-sm font-medium">
        <span>{title} <span className="font-normal text-muted-foreground">cumulative, {unit}</span></span>
        <Button size="xs" variant="ghost" onClick={() => setTable((v) => !v)} className="cursor-pointer">
          {table ? 'Show chart' : 'Show table'}
        </Button>
      </figcaption>
      {table ? (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-right text-muted-foreground">
              <th className="py-1 text-left font-medium">Months</th>
              {series.map((s) => <th key={s.key} className="py-1 pl-3 font-medium">{s.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.x} className="border-t border-border/40 text-right font-mono tabular-nums">
                <td className="py-1.5 text-left font-sans">{d.x}</td>
                {series.map((s) => <td key={s.key} className="py-1.5 pl-3">{fmtNumber(d[s.key as 'actual'])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.6} />
              <XAxis dataKey="x" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} tickLine={false} axisLine={{ stroke: 'var(--border)' }} />
              <YAxis tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} tickLine={false} axisLine={false} width={64} tickFormatter={(v: number) => fmtNumber(v)} />
              <Tooltip
                formatter={(v) => fmtNumber(typeof v === 'number' ? v : null)}
                contentStyle={{ background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12 }}
                labelStyle={{ color: 'var(--popover-foreground)' }}
                itemStyle={{ color: 'var(--popover-foreground)' }}
              />
              <Legend iconType="plainline" formatter={(v) => <span className="text-xs text-foreground">{v}</span>} />
              {series.map((s) => (
                <Line
                  key={s.key}
                  dataKey={s.key}
                  name={s.name}
                  stroke={s.color}
                  strokeWidth={2}
                  strokeDasharray={s.dash}
                  dot={s.dash ? false : { r: 4, fill: s.color, strokeWidth: 0 }}
                  connectNulls
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  );
}
