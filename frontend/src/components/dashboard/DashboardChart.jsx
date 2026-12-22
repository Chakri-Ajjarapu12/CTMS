import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import Card from '../ui/Card';
import EmptyState from '../common/EmptyState';
import './DashboardChart.css';

const DEFAULT_COLORS = ['#12366B', '#1677F2', '#16A36A', '#F5A623', '#E53935', '#64748B'];

/**
 * Reusable Recharts wrapper supporting bar, line, pie, and donut charts
 * with responsive containers, tooltips, legends, and accessible text tables.
 */
export function DashboardChart({
  title,
  subtitle,
  badge = null,
  type = 'bar',
  data = [],
  xKey = 'name',
  series = [],
  height = 280,
}) {
  const isCircular = type === 'pie' || type === 'donut';
  const valueKey = series[0]?.dataKey || 'value';

  return (
    <Card className="ctms-chart-card">
      <div className="ctms-chart-card__header">
        <div>
          <h2 className="ctms-chart-card__title">{title}</h2>
          {subtitle && <p className="ctms-chart-card__subtitle">{subtitle}</p>}
        </div>
        {badge}
      </div>

      {!data.length ? (
        <EmptyState
          title="No chart data yet"
          description="Visualization will appear once historical records are available."
        />
      ) : (
        <div className="ctms-chart-card__body" role="img" aria-label={title}>
          <ResponsiveContainer width="100%" height={height}>
            {type === 'bar' ? (
              <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6EEF8" />
                <XAxis dataKey={xKey} tick={{ fontSize: 12, fill: '#526685' }} />
                <YAxis tick={{ fontSize: 12, fill: '#526685' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #D9E4F2',
                    fontSize: '0.82rem',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '0.8rem' }} />
                {series.map((item, idx) => (
                  <Bar
                    key={item.dataKey}
                    dataKey={item.dataKey}
                    name={item.name || item.dataKey}
                    fill={item.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length]}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={38}
                  />
                ))}
              </BarChart>
            ) : type === 'line' ? (
              <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6EEF8" />
                <XAxis dataKey={xKey} tick={{ fontSize: 12, fill: '#526685' }} />
                <YAxis tick={{ fontSize: 12, fill: '#526685' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #D9E4F2',
                    fontSize: '0.82rem',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '0.8rem' }} />
                {series.map((item, idx) => (
                  <Line
                    key={item.dataKey}
                    type="monotone"
                    dataKey={item.dataKey}
                    name={item.name || item.dataKey}
                    stroke={item.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length]}
                    strokeWidth={2.5}
                    dot={{ r: 3.5 }}
                    activeDot={{ r: 5 }}
                  />
                ))}
              </LineChart>
            ) : (
              <PieChart>
                <Pie
                  data={data}
                  dataKey={valueKey}
                  nameKey={xKey}
                  cx="50%"
                  cy="48%"
                  innerRadius={type === 'donut' ? '55%' : 0}
                  outerRadius="80%"
                  paddingAngle={type === 'donut' ? 3 : 0}
                >
                  {data.map((entry, idx) => (
                    <Cell
                      key={entry[xKey] || idx}
                      fill={entry.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #D9E4F2',
                    fontSize: '0.82rem',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '0.8rem' }} />
              </PieChart>
            )}
          </ResponsiveContainer>

          {/* Accessible tabular alternative for screen readers */}
          <table className="sr-only">
            <caption>{title} data table</caption>
            <thead>
              <tr>
                <th>{xKey}</th>
                {isCircular ? (
                  <th>{valueKey}</th>
                ) : (
                  series.map((s) => <th key={s.dataKey}>{s.name || s.dataKey}</th>)
                )}
              </tr>
            </thead>
            <tbody>
              {data.map((row, idx) => (
                <tr key={row[xKey] || idx}>
                  <td>{row[xKey]}</td>
                  {isCircular ? (
                    <td>{row[valueKey]}</td>
                  ) : (
                    series.map((s) => <td key={s.dataKey}>{row[s.dataKey]}</td>)
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export default DashboardChart;
