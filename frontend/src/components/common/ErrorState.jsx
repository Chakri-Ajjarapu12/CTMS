import { AlertTriangle, RefreshCw } from 'lucide-react';
import Button from '../ui/Button';
import './ErrorState.css';

export function ErrorState({
  title = 'Unable to load data',
  message = 'Something went wrong while fetching dashboard data. Please try again.',
  onRetry,
}) {
  return (
    <div className="ctms-error-state" role="alert">
      <span className="ctms-error-state__icon" aria-hidden="true">
        <AlertTriangle size={24} />
      </span>
      <h3 className="ctms-error-state__title">{title}</h3>
      <p className="ctms-error-state__message">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw size={15} aria-hidden="true" />
          Retry
        </Button>
      )}
    </div>
  );
}

export default ErrorState;
