import { PieChart as PieIcon } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { formatCount, formatPct } from '@livepulse/contracts';
import { Card, CardHeader, EmptyState, Skeleton } from '../../design-system/index.js';
import { useChartTheme } from '../../design-system/useChartTheme.js';
import styles from './charts.module.css';

/**
 * Share of memberships sold to new joiners versus renewals for the selected gym and range.
 *
 * @param {{ mix: { new: number, renewal: number, new_pct: number, renewal_pct: number } | null, rangeLabel: string, loading: boolean }} props
 */
export function NewVsRenewalDonut({ mix, rangeLabel, loading }) {
  const theme = useChartTheme();
  const data = mix
    ? [
        { name: 'New joiners', value: mix.new, pct: mix.new_pct, colour: theme.primary },
        { name: 'Renewals', value: mix.renewal, pct: mix.renewal_pct, colour: theme.secondary },
      ]
    : [];
  const total = mix ? mix.new + mix.renewal : 0;

  return (
    <Card aria-labelledby="mix-title">
      <CardHeader
        id="mix-title"
        icon={<PieIcon />}
        eyebrow={`Selected location · ${rangeLabel}`}
        title="New vs renewal"
      />
      {loading ? (
        <Skeleton height={220} />
      ) : total === 0 ? (
        <EmptyState title="No memberships sold in this period" />
      ) : (
        <div className={styles.donutWrap}>
          <div className={styles.donut}>
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={62}
                  outerRadius={90}
                  paddingAngle={2}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {data.map((slice) => (
                    <Cell key={slice.name} fill={slice.colour} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: theme.surface,
                    border: `1px solid ${theme.border}`,
                    borderRadius: 8,
                  }}
                  itemStyle={{ color: theme.textSecondary }}
                  formatter={(value, name) => [`${formatCount(Number(value))} memberships`, name]}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className={styles.donutCentre} aria-hidden="true">
              <strong>{formatPct(mix?.new_pct)}</strong>
              <span>new</span>
            </div>
          </div>
          <ul className={styles.legendList}>
            {data.map((slice) => (
              <li key={slice.name}>
                <span className={styles.swatch} style={{ background: slice.colour }} />
                {slice.name}
                <strong>{formatPct(slice.pct)}</strong>
                <span className={styles.muted}>{formatCount(slice.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
