import React from 'react';
import { Loader2 } from 'lucide-react';

const BASE_STYLES =
  'inline-flex items-center justify-center font-medium transition-all duration-150 rounded-button focus:outline-none focus:ring-2 focus:ring-offset-1 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed disabled:active:scale-100 select-none';

const SIZE_STYLES = {
  sm: 'text-xs px-3 py-1.5 gap-1.5',
  md: 'text-sm px-4 py-2 gap-2',
  lg: 'text-base px-6 py-3 gap-2.5',
};

const VARIANT_STYLES = {
  primary:
    'bg-brand-primary text-white hover:bg-blue-700 focus:ring-brand-primary shadow-sm hover:shadow',
  secondary:
    'bg-brand-veryLight text-brand-primary border border-brand-border hover:bg-brand-sky hover:border-blue-300 focus:ring-brand-primary',
  white:
    'bg-white text-brand-primary hover:bg-blue-50 focus:ring-white shadow-sm font-semibold',
  outline:
    'bg-transparent text-brand-text border border-brand-border hover:bg-brand-veryLight hover:text-brand-primary hover:border-brand-primary focus:ring-brand-primary',
  ghost:
    'bg-transparent text-brand-muted hover:bg-slate-100 hover:text-brand-text focus:ring-slate-400',
  destructive:
    'bg-red-50 text-red-700 border border-red-200 hover:bg-red-600 hover:text-white focus:ring-red-500',
  gradient:
    'gradient-brand text-white hover:bg-blue-700 shadow-sm hover:shadow-card-hover focus:ring-brand-primary',
};

/** Shared class string so links can look exactly like buttons (see LinkButton). */
export function buttonClasses(variant = 'primary', size = 'md') {
  return `${BASE_STYLES} ${SIZE_STYLES[size] || SIZE_STYLES.md} ${
    VARIANT_STYLES[variant] || VARIANT_STYLES.primary
  }`;
}

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled = false,
  leftIcon: LeftIcon,
  rightIcon: RightIcon,
  className = '',
  type = 'button',
  ...props
}) {
  const isDisabled = disabled || isLoading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={`${buttonClasses(variant, size)} ${className}`}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
      ) : LeftIcon ? (
        <LeftIcon className="w-4 h-4 shrink-0" />
      ) : null}

      <span>{children}</span>

      {!isLoading && RightIcon && <RightIcon className="w-4 h-4 shrink-0" />}
    </button>
  );
}
