import React from 'react';
import { Loader2 } from 'lucide-react';

export default function PageLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[60vh] w-full flex flex-col items-center justify-center gap-3 p-8 text-center"
    >
      <Loader2 className="w-6 h-6 text-brand-primary animate-spin" aria-hidden="true" />
      <p className="text-sm text-slate-600">Loading...</p>
    </div>
  );
}
