import { Link } from 'react-router-dom';
import './Button.css';

/**
 * Reusable institutional button supporting native buttons, links, and React Router navigation.
 */
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  to,
  href,
  type = 'button',
  className = '',
  ...props
}) {
  const classes = [
    'ctms-btn',
    `ctms-btn--${variant}`,
    size !== 'md' ? `ctms-btn--${size}` : '',
    fullWidth ? 'ctms-btn--full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (to) {
    return (
      <Link to={to} className={classes} {...props}>
        {children}
      </Link>
    );
  }

  if (href) {
    return (
      <a href={href} className={classes} {...props}>
        {children}
      </a>
    );
  }

  return (
    <button type={type} className={classes} {...props}>
      {children}
    </button>
  );
}

export default Button;
