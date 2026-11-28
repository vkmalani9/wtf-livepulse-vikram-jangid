import { Trophy } from 'lucide-react';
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
import { formatINR, formatLakh } from '@livepulse/contracts';
import { Card, CardHeader, Skeleton } from '../../design-system/index.js';
import { useChartTheme } from '../../design-system/useChartTheme.js';
import { shortGymName } from '../live-dashboard/model.js';
import styles from './charts.module.css';

/**
 * Every location ranked by membership revenue over the last 30 days; the selected gym is
 * highlighted in brand red.
 *
 * @param {{ rows: Array<{ gym_id: string, gym_name: string, total_revenue: number, rank: number }>, selectedGymId: string | null, loading: boolean }} props
 */
export function CrossGymChart({ rows, selectedGymId, loading }) {
  const theme = useChartTheme();
  const data = rows.map((row) => ({ ...row, label: `${row.rank}. ${shortGymName(row.gym_name)}` }));
  return (
    <Card aria-labelledby="cross-gym-title">
      <CardHeader
        id="cross-gym-title"
        icon={<Trophy />}
        eyebrow="All locations · last 30 days"
        title="Cross-gym revenue"
      />
      {loading ? (
        <Skeleton height={320} />
      ) : (
        <div className={styles.chart}>
          <ResponsiveContainer width="100%" height={340}>
            <BarChart
              data={data}
              layout="vertical"
              margin={{ top: 0, right: 16, bottom: 0, left: 8 }}
            >
              <CartesianGrid stroke={theme.grid} horizontal={false} />
              <XAxis
                type="number"
                stroke={theme.axis}
                tickLine={false}
                axisLine={false}
                tickFormatter={(value) => formatLakh(value)}
              />
              <YAxis
                type="category"
                dataKey="label"
                stroke={theme.axis}
                tickLine={false}
                axisLine={false}
                width={136}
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
                formatter={(value) => [formatINR(Number(value)), 'Revenue']}
              />
              <Bar dataKey="total_revenue" radius={[0, 6, 6, 0]} maxBarSize={22}>
                {data.map((row) => (
                  <Cell
                    key={row.gym_id}
                    fill={row.gym_id === selectedGymId ? theme.primary : theme.tertiary}
                    fillOpacity={row.gym_id === selectedGymId ? 1 : 0.55}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
