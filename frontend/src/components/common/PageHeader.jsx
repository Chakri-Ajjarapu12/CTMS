import './PageHeader.css';

export function PageHeader({ title, subtitle, badge = null, actions = null }) {
  return (
    <div className="ctms-page-header">
      <div className="ctms-page-header__meta">
        {badge && <div style={{ marginBottom: '0.25rem' }}>{badge}</div>}
        <h1 className="ctms-page-header__title">{title}</h1>
        {subtitle && <p className="ctms-page-header__subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="ctms-page-header__actions">{actions}</div>}
    </div>
  );
}

export default PageHeader;
