import React from 'react';
import { Link } from 'react-router-dom';
import { formatPrice } from '@/utils/marketplace';

/** One listing in a grid: title, seller, category, license and price. */
export default function ListingCard({ listing, footer = null }) {
  return (
    <article className="flex flex-col bg-white rounded-2xl border border-slate-200 overflow-hidden">
      {listing.cover_image_url ? (
        <img src={listing.cover_image_url} alt="" className="h-36 w-full object-cover bg-slate-100" loading="lazy" />
      ) : (
        <div className="h-36 w-full bg-slate-100" aria-hidden="true" />
      )}
      <div className="flex flex-1 flex-col p-4 gap-2">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 leading-snug">
            <Link to={`/marketplace/${listing.project_id}`} className="hover:text-blue-700">
              {listing.project_title}
            </Link>
          </h3>
          <span className="shrink-0 text-sm font-semibold text-slate-900">
            {formatPrice(listing.listing_type, listing.price_paise)}
          </span>
        </div>
        {listing.seller_name ? <p className="text-xs text-slate-500">By {listing.seller_name}</p> : null}
        {listing.short_description ? (
          <p className="text-sm text-slate-600 line-clamp-2">{listing.short_description}</p>
        ) : null}
        <p className="mt-auto pt-2 text-xs text-slate-500">
          {listing.category} · {listing.license}
        </p>
        {footer}
      </div>
    </article>
  );
}
