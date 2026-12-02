import React from 'react';
import { Link } from 'react-router-dom';
import { buttonClasses } from './Button';

/**
 * A router Link that looks like a Button. Use this instead of wrapping
 * <Button> inside <Link>, which nests a button inside an anchor.
 */
export default function LinkButton({
  to,
  children,
  variant = 'primary',
  size = 'md',
  leftIcon: LeftIcon,
  rightIcon: RightIcon,
  className = '',
  ...props
}) {
  return (
    <Link to={to} className={`${buttonClasses(variant, size)} ${className}`} {...props}>
      {LeftIcon ? <LeftIcon className="w-4 h-4 shrink-0" aria-hidden="true" /> : null}
      <span>{children}</span>
      {RightIcon ? <RightIcon className="w-4 h-4 shrink-0" aria-hidden="true" /> : null}
    </Link>
  );
}
