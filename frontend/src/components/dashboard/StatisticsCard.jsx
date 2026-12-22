import Card from '../ui/Card';
import './StatisticsCard.css';

export function StatisticsCard({
  icon: Icon,
  label,
  value,
  trend = null,
  trendDirection = 'neutral',
  tone = 'primary',
}) {
  const iconClass = [
    'ctms-stat-card__icon',
    tone !== 'primary' ? `ctms-stat-card__icon--${tone}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const trendClass = [
    'ctms-stat-card__trend',
    trendDirection === 'up' ? 'ctms-stat-card__trend--up' : '',
    trendDirection === 'down' ? 'ctms-stat-card__trend--down' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Card className="ctms-stat-card" interactive>
      <div className="ctms-stat-card__top">
        <span className={iconClass} aria-hidden="true">
          <Icon size={22} />
        </span>
        {trend && <span className={trendClass}>{trend}</span>}
      </div>
      <div>
        <div className="ctms-stat-card__value">{value ?? '—'}</div>
        <div className="ctms-stat-card__label">{label}</div>
      </div>
    </Card>
  );
}

export default StatisticsCard;
