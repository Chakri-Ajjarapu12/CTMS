import Card from '../ui/Card';
import EmptyState from '../common/EmptyState';
import './ActivityPanel.css';

export function ActivityPanel({ title = 'Recent Activities', badge = null, items = [] }) {
  return (
    <Card style={{ height: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          marginBottom: '1rem',
        }}
      >
        <h2 style={{ fontSize: '1.125rem' }}>{title}</h2>
        {badge}
      </div>

      {!items.length ? (
        <EmptyState
          title="No recent activity"
          description="Operational events will appear here as fleet and trip modules go live."
        />
      ) : (
        <ul className="ctms-activity-list">
          {items.map((item) => (
            <li key={item.id} className="ctms-activity-item">
              <span
                className="ctms-activity-dot"
                style={item.color ? { backgroundColor: item.color } : undefined}
                aria-hidden="true"
              />
              <div style={{ minWidth: 0 }}>
                <div className="ctms-activity-title">{item.title}</div>
                <div className="ctms-activity-meta">
                  {item.detail} &bull; {item.timestamp}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default ActivityPanel;
