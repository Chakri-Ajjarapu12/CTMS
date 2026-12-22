import './Badge.css';

export function Badge({ children, tone = 'info', className = '' }) {
  const classes = ['ctms-badge', `ctms-badge--${tone}`, className]
    .filter(Boolean)
    .join(' ');

  return <span className={classes}>{children}</span>;
}

export default Badge;
