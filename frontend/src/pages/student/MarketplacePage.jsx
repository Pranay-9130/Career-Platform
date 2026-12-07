import React, { useEffect, useState } from 'react';
import { Store } from 'lucide-react';
import Button from '@/components/common/Button';
import EmptyState from '@/components/common/EmptyState';
import LinkButton from '@/components/common/LinkButton';
import ListingCard from '@/components/marketplace/ListingCard';
import { marketplaceService } from '@/services/marketplaceService';

const PAGE_SIZE = 24;

export default function MarketplacePage() {
  const [config, setConfig] = useState(null);
  const [category, setCategory] = useState('');
  const [listingType, setListingType] = useState('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    marketplaceService.getSettings().then(setConfig).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    marketplaceService
      .browse({ category, listingType, q: search, limit: PAGE_SIZE, offset })
      .then((data) => active && setPage(data || { items: [], total: 0 }))
      .catch(() => active && setError('Could not load the marketplace.'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [category, listingType, search, offset]);

  const onSearch = (event) => {
    event.preventDefault();
    setOffset(0);
    setSearch(query);
  };

  const pageEnd = Math.min(offset + PAGE_SIZE, page.total);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Project marketplace</h1>
          <p className="text-sm text-slate-600 mt-1">
            Student projects you can download, with setup steps and a clear license.
          </p>
        </div>
        <div className="flex gap-2">
          <LinkButton to="/library" variant="outline" size="sm">My library</LinkButton>
          <LinkButton to="/marketplace/my-listings" size="sm">Sell a project</LinkButton>
        </div>
      </div>

      <form onSubmit={onSearch} className="flex flex-col md:flex-row gap-2">
        <label htmlFor="market-search" className="sr-only">Search projects</label>
        <input
          id="market-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by title or description"
          maxLength={100}
          className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        />
        <label htmlFor="market-category" className="sr-only">Category</label>
        <select
          id="market-category"
          value={category}
          onChange={(e) => { setCategory(e.target.value); setOffset(0); }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All categories</option>
          {(config?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <label htmlFor="market-type" className="sr-only">Price</label>
        <select
          id="market-type"
          value={listingType}
          onChange={(e) => { setListingType(e.target.value); setOffset(0); }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">Free and paid</option>
          <option value="free">Free</option>
          <option value="paid">Paid</option>
        </select>
        <Button type="submit" variant="outline">Search</Button>
      </form>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {loading ? (
        <p className="text-sm text-slate-500">Loading projects...</p>
      ) : page.items.length === 0 ? (
        <EmptyState
          icon={Store}
          title="No projects here yet"
          text="Try another category, or list one of your own projects."
          action={{ to: '/marketplace/my-listings', label: 'Sell a project' }}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {page.items.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
          </div>
          {page.total > PAGE_SIZE ? (
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>{offset + 1} to {pageEnd} of {page.total}</span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Previous</Button>
                <Button variant="outline" size="sm" disabled={pageEnd >= page.total}
                  onClick={() => setOffset(offset + PAGE_SIZE)}>Next</Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
