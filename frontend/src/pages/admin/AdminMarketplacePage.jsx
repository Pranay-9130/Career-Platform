import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import Button from '@/components/common/Button';
import { marketplaceService } from '@/services/marketplaceService';
import { errorMessage, formatPrice, listingStatusLabel, rupeesToPaise } from '@/utils/marketplace';

const QUEUES = ['in_review', 'live', 'changes_requested', 'rejected', 'delisted'];

export default function AdminMarketplacePage() {
  const [queue, setQueue] = useState('in_review');
  const [page, setPage] = useState({ items: [], total: 0 });
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [settings, setSettings] = useState(null);
  const [minPrice, setMinPrice] = useState('');
  const [settingsNotice, setSettingsNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setPage(await marketplaceService.getReviewQueue(queue));
    } catch {
      setError('Could not load listings.');
    }
  }, [queue]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    marketplaceService.getAdminSettings().then((data) => {
      setSettings(data);
      setMinPrice(String(data.min_price_paise / 100));
    }).catch(() => {});
  }, []);

  const review = async (listing, action) => {
    setBusyId(listing.id);
    setError('');
    try {
      await marketplaceService.review(listing.id, action, notes[listing.id]);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Could not save the review.'));
    } finally {
      setBusyId(null);
    }
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    setSettingsNotice('');
    const paise = rupeesToPaise(minPrice);
    if (paise === null) {
      setSettingsNotice('Enter the lowest price in rupees.');
      return;
    }
    try {
      const data = await marketplaceService.updateAdminSettings({ min_price_paise: paise });
      setSettings(data);
      setSettingsNotice('Saved.');
    } catch (err) {
      setSettingsNotice(errorMessage(err, 'Could not save.'));
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Marketplace listings</h1>
          <p className="text-sm text-slate-600 mt-1">Check each listing before students can see it.</p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="market-queue" className="sr-only">Show listings</label>
          <select id="market-queue" value={queue} onChange={(e) => setQueue(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
            {QUEUES.map((q) => <option key={q} value={q}>{listingStatusLabel(q)}</option>)}
          </select>
          <Button variant="outline" size="sm" leftIcon={RefreshCw} onClick={load}>Refresh</Button>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {page.items.length === 0 ? (
        <p className="text-sm text-slate-500">No listings here.</p>
      ) : (
        <ul className="space-y-3">
          {page.items.map((listing) => {
            const reviewable = listing.status === 'in_review' || listing.status === 'changes_requested';
            return (
              <li key={listing.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <Link to={`/projects/${listing.project_slug}`} className="text-sm font-semibold text-slate-900 hover:text-blue-700">
                      {listing.project_title}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {listing.seller_name} · {formatPrice(listing.listing_type, listing.price_paise)} · {listing.category} · {listing.license}
                    </p>
                  </div>
                  <span className="text-xs text-slate-600">{listingStatusLabel(listing.status)}</span>
                </div>
                {listing.setup_instructions ? (
                  <p className="text-sm text-slate-700 whitespace-pre-line line-clamp-4">{listing.setup_instructions}</p>
                ) : null}
                {reviewable ? (
                  <div className="flex flex-col md:flex-row gap-2">
                    <label htmlFor={`note-${listing.id}`} className="sr-only">Note to the seller</label>
                    <input id={`note-${listing.id}`} maxLength={2000} value={notes[listing.id] || ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [listing.id]: e.target.value }))}
                      placeholder="Note to the seller (needed to ask for changes or reject)"
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                    <div className="flex gap-2">
                      <Button size="sm" isLoading={busyId === listing.id} onClick={() => review(listing, 'approve')}>Approve</Button>
                      <Button size="sm" variant="outline" disabled={busyId === listing.id}
                        onClick={() => review(listing, 'request_changes')}>Ask for changes</Button>
                      <Button size="sm" variant="destructive" disabled={busyId === listing.id}
                        onClick={() => review(listing, 'reject')}>Reject</Button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={saveSettings} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-end gap-3">
        <div>
          <label htmlFor="market-min-price" className="block text-sm font-medium text-slate-700 mb-1">Lowest price for paid listings (Rs)</label>
          <input id="market-min-price" inputMode="decimal" value={minPrice} onChange={(e) => setMinPrice(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        </div>
        <Button type="submit" variant="outline" disabled={!settings}>Save</Button>
        {settingsNotice ? <p role="status" className="text-sm text-slate-700">{settingsNotice}</p> : null}
      </form>
    </div>
  );
}
