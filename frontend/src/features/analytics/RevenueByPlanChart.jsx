import { BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCount, formatINR, formatLakh } from '@livepulse/contracts';
import { Card, CardHeader, Skeleton } from '../../design-system/index.js';
import { useChartTheme } from '../../design-system/useChartTheme.js';
import styles from './charts.module.css';

const PLAN_LABEL = { monthly: 'Monthly', quarterly: 'Quarterly', annual: 'Annual' };

/**
 * Membership revenue by plan type for the selected gym and date range.
 *
 * @param {{ rows: Array<{ plan_type: string, total: number, count: number }>, rangeLabel: string, loading: boolean }} props
 */
export function RevenueByPlanChart({ rows, rangeLabel, loading }) {
  const theme = useChartTheme();
  const data = rows.map((row) => ({ ...row, label: PLAN_LABEL[row.plan_type] ?? row.plan_type }));
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const colours = [theme.primary, theme.secondary, theme.tertiary];

  return (
    <Card aria-labelledby="plan-revenue-title">
      <CardHeader
        id="plan-revenue-title"
        icon={<BarChart3 />}
        eyebrow={`Selected location · ${rangeLabel}`}
        title="Revenue by plan"
        description={loading ? undefined : `${formatINR(total)} across all plans`}
      />
      {loading ? (
        <Skeleton height={220} />
      ) : (
        <>
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
                <CartesianGrid stroke={theme.grid} vertical={false} />
                <XAxis dataKey="label" stroke={theme.axis} tickLine={false} axisLine={false} />
                <YAxis
                  stroke={theme.axis}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(value) => formatLakh(value)}
                  width={72}
                />
                <Tooltip
                  cursor={{ fill: theme.grid }}
                  contentStyle={{
                    background: theme.surface,
                    border: `1px solid ${theme.border}`,
                    borderRadius: 8,
                  }}
                  labelStyle={{ color: theme.text }}
                  itemStyle={{ color: theme.textSecondary }}
                  formatter={(value, _name, item) => [
                    `${formatINR(Number(value))} · ${formatCount(item.payload.count)} sold`,
                    'Revenue',
                  ]}
                />
                <Bar dataKey="total" radius={[6, 6, 0, 0]} maxBarSize={64}>
                  {data.map((row, index) => (
                    <Cell key={row.plan_type} fill={colours[index % colours.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className={styles.legendList}>
            {data.map((row, index) => (
              <li key={row.plan_type}>
                <span
                  className={styles.swatch}
                  style={{ background: colours[index % colours.length] }}
                />
                {row.label}
                <strong>{formatINR(row.total)}</strong>
                <span className={styles.muted}>{formatCount(row.count)} sold</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
