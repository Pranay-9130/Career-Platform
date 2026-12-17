import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { getPageMeta } from '@/constants/navigation';
import { formatTitle } from '@/seo/pages';

/** Top bar title from the nav config; detail pages get one back link to their list. */
export default function PageTitle() {
  const { pathname } = useLocation();
  const { title, back } = getPageMeta(pathname);

  // Browser tab title for signed-in pages, so it never keeps the last page's name
  // (like "Log In"). Pages with their own <SEO> run after this and keep their title.
  useEffect(() => {
    document.title = formatTitle(title);
  }, [pathname, title]);

  return (
    <div className="flex min-w-0 items-center gap-2">
      {back && (
        <Link
          to={back.path}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">{back.label}</span>
          <span className="sr-only sm:hidden">Back to {back.label}</span>
        </Link>
      )}
      {back && <span className="hidden h-5 w-px bg-slate-200 sm:block" aria-hidden="true" />}
      <p className="truncate text-[15px] font-semibold text-slate-900">{title}</p>
    </div>
  );
}
