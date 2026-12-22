import { Link, useLocation } from 'react-router-dom';
import './Navigation.css';

const NAV_ITEMS = [
  { label: 'Home', hash: '', href: '/' },
  { label: 'Roles', hash: '#roles', href: '/#roles' },
  { label: 'Features', hash: '#features', href: '/#features' },
  { label: 'System Status', hash: '#status', href: '/#status' },
  { label: 'Contact', hash: '#contact', href: '/#contact' },
];

/**
 * Responsive primary navigation shared by desktop header and collapsible mobile drawer.
 */
export function Navigation({ onNavigate, className = '' }) {
  const location = useLocation();
  const onHomePage = location.pathname === '/';

  return (
    <nav aria-label="Primary navigation" className={className}>
      <ul className="ctms-nav__list">
        {NAV_ITEMS.map((item) => {
          const isHome = item.hash === '';
          const isActive = isHome
            ? onHomePage && !location.hash
            : onHomePage && location.hash === item.hash;
          const resolvedHref = onHomePage && !isHome ? item.hash : item.href;

          return (
            <li key={item.href}>
              {isHome ? (
                <Link
                  to="/"
                  className={`ctms-nav__link${isActive ? ' ctms-nav__link--active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    if (onNavigate) onNavigate();
                  }}
                >
                  {item.label}
                </Link>
              ) : (
                <a
                  href={resolvedHref}
                  className={`ctms-nav__link${isActive ? ' ctms-nav__link--active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    if (onNavigate) onNavigate();
                  }}
                >
                  {item.label}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default Navigation;
