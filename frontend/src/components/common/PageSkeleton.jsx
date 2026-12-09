import React from 'react';
import Skeleton from './Skeleton';

// Shown inside the layout while a page's code loads, so a click gives
// immediate feedback instead of leaving the previous page on screen.
export default function PageSkeleton({ padded = false }) {
  return (
    <div role="status" aria-busy="true" className={`w-full max-w-6xl mx-auto space-y-6 ${padded ? 'p-4 sm:p-6 lg:p-8' : ''}`}>
      <span className="sr-only">Loading...</span>
      <div className="space-y-3">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28" rounded="rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-64" rounded="rounded-2xl" />
    </div>
  );
}
