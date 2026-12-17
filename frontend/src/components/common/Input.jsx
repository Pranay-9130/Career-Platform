import React, { forwardRef, useId } from 'react';
import { AlertCircle } from 'lucide-react';

const Input = forwardRef(function Input(
  {
    label,
    error,
    helperText,
    id,
    type = 'text',
    disabled = false,
    required = false,
    leftIcon: LeftIcon,
    rightIcon: RightIcon,
    // The page puts its own 32px button at the right edge (show password).
    // Text and the error icon then stay clear of it.
    trailingAction = false,
    className = '',
    containerClassName = '',
    ...props
  },
  ref
) {
  // Every field gets an id, so its label and hint stay linked even without id or name.
  const autoId = useId();
  const inputId = id || (props.name ? `input-${props.name}` : `input-${autoId}`);

  return (
    <div className={`w-full ${containerClassName}`}>
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-semibold text-brand-text mb-1.5"
        >
          {label}
          {required && <span className="text-brand-error ml-1">*</span>}
        </label>
      )}

      <div className="relative rounded-lg">
        {LeftIcon && (
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-brand-muted">
            <LeftIcon className="w-4 h-4" />
          </div>
        )}

        <input
          ref={ref}
          id={inputId}
          type={type}
          disabled={disabled}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={
            error
              ? `${inputId}-error`
              : helperText
              ? `${inputId}-helper`
              : undefined
          }
          className={`w-full text-sm bg-white border rounded-lg transition-colors duration-150 placeholder:text-slate-500 focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-500 disabled:cursor-not-allowed ${
            LeftIcon ? 'pl-9' : 'pl-3.5'
          } ${
            trailingAction ? (error ? 'pr-16' : 'pr-10') : RightIcon || error ? 'pr-9' : 'pr-3.5'
          } py-2.5 ${
            error
              ? 'border-brand-error text-brand-text focus:border-brand-error focus:ring-brand-error/20'
              : 'border-brand-border text-brand-text hover:border-blue-300 focus:border-brand-primary focus:ring-brand-primary/20'
          } ${className}`}
          {...props}
        />

        {error ? (
          <div className={`absolute inset-y-0 ${trailingAction ? 'right-9' : 'right-0 pr-3'} flex items-center pointer-events-none text-brand-error`}>
            <AlertCircle className="w-4 h-4" />
          </div>
        ) : RightIcon ? (
          <div className="absolute inset-y-0 right-0 pr-3 flex items-center text-brand-muted">
            <RightIcon className="w-4 h-4" />
          </div>
        ) : null}
      </div>

      {error ? (
        <p id={`${inputId}-error`} className="mt-1.5 text-xs text-brand-error flex items-center gap-1">
          {error}
        </p>
      ) : helperText ? (
        <p id={`${inputId}-helper`} className="mt-1.5 text-xs text-brand-muted">{helperText}</p>
      ) : null}
    </div>
  );
});

export default Input;
