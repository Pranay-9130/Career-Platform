import React from 'react';
import { Link } from 'react-router-dom';
import SEO from '@/components/common/SEO';

export default function NotFoundPage() {
  return (
    <div className="py-24 text-center px-4 max-w-lg mx-auto">
      <SEO
        title="404 | Page Not Found"
        description="The page you are looking for does not exist or has been relocated."
        noindex={true}
      />
      <h1 className="text-6xl font-display font-extrabold text-brand-primary">404</h1>
      <h2 className="mt-4 text-2xl font-bold text-brand-text">Page Not Found</h2>
      <p className="mt-2 text-brand-muted text-sm leading-relaxed">
        The page you are looking for does not exist, has been removed, or was relocated.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/"
          className="inline-flex items-center px-5 py-2.5 rounded-xl bg-brand-primary text-white text-sm font-semibold hover:bg-blue-700 transition-colors shadow-xs"
        >
          Return to Home
        </Link>
        <Link
          to="/projects"
          className="inline-flex items-center px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors"
        >
          Explore Projects
        </Link>
      </div>
    </div>
  );
}
