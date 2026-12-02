import React from 'react';

export default function Skeleton({ className = '', rounded = 'rounded-lg' }) {
  return (
    <span
      aria-hidden="true"
      className={`block animate-pulse bg-slate-200/70 ${rounded} ${className}`}
    />
  );
}
