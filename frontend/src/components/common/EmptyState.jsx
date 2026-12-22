import { Inbox } from 'lucide-react';
import './EmptyState.css';

export function EmptyState({ icon: Icon = Inbox, title, description, action = null }) {
  return (
    <div className="ctms-empty-state">
      <span className="ctms-empty-state__icon" aria-hidden="true">
        <Icon size={26} />
      </span>
      <h3 className="ctms-empty-state__title">{title}</h3>
      {description && <p className="ctms-empty-state__description">{description}</p>}
      {action && <div className="ctms-empty-state__action">{action}</div>}
    </div>
  );
}

export default EmptyState;
