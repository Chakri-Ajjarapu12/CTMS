import './Card.css';

/**
 * Reusable rounded card container with consistent institutional shadow and spacing.
 */
export function Card({
  children,
  padding = 'default',
  interactive = false,
  tinted = false,
  as: Component = 'div',
  className = '',
  ...props
}) {
  const classes = [
    'ctms-card',
    padding !== 'default' ? `ctms-card--${padding}` : '',
    interactive ? 'ctms-card--interactive' : '',
    tinted ? 'ctms-card--tinted' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Component className={classes} {...props}>
      {children}
    </Component>
  );
}

export default Card;
