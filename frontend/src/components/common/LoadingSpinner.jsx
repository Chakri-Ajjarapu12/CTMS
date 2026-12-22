import './LoadingSpinner.css';

export function LoadingSpinner({ label = 'Loading...', size = 'md', compact = false }) {
  return (
    <div
      className={`ctms-spinner-wrap${compact ? ' ctms-spinner-wrap--compact' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className={`ctms-spinner ctms-spinner--${size}`} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export default LoadingSpinner;
