import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '@/components/common/Button';
import { marketplaceService } from '@/services/marketplaceService';
import { projectService } from '@/services/projectService';
import {
  errorMessage,
  formatPrice,
  listingPayload,
  listingStatusLabel,
  validateListingDraft,
} from '@/utils/marketplace';

const EMPTY_DRAFT = {
  projectId: '',
  listingType: 'free',
  price: '',
  category: '',
  license: '',
  setupInstructions: '',
  ownershipConfirmed: false,
};

const fieldClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm';

export default function MyListingsPage() {
  const [config, setConfig] = useState(null);
  const [projects, setProjects] = useState([]);
  const [listings, setListings] = useState([]);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = async () => {
    const [mine, settings, submissions] = await Promise.all([
      marketplaceService.getMyListings(),
      marketplaceService.getSettings(),
      projectService.getMySubmissions(),
    ]);
    setListings(Array.isArray(mine) ? mine : []);
    setConfig(settings);
    setProjects((Array.isArray(submissions) ? submissions : []).filter((p) => p.status === 'Published'));
  };

  useEffect(() => {
    load().catch(() => setError('Could not load your listings.'));
  }, []);

  const listingByProject = useMemo(
    () => Object.fromEntries(listings.map((l) => [String(l.project_id), l])),
    [listings]
  );

  const set = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setDraft((prev) => ({ ...prev, [field]: value }));
  };

  const editListing = (listing) => {
    setDraft({
      projectId: String(listing.project_id),
      listingType: listing.listing_type,
      price: listing.price_paise ? String(listing.price_paise / 100) : '',
      category: listing.category,
      license: listing.license,
      setupInstructions: listing.setup_instructions || '',
      ownershipConfirmed: false,
    });
    setNotice('');
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    setNotice('');
    const problem = validateListingDraft(draft, config);
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setSaving(true);
    try {
      await marketplaceService.saveListing(draft.projectId, listingPayload(draft));
      setDraft(EMPTY_DRAFT);
      setNotice('Sent for review. It goes live once an admin approves it.');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Could not save the listing. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const takeDown = async (listing) => {
    try {
      await marketplaceService.delist(listing.project_id);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Could not take the listing down.'));
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-12">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">My listings</h1>
        <p className="text-sm text-slate-600 mt-1">
          Offer a published project in the <Link to="/marketplace" className="text-blue-700 hover:underline">marketplace</Link>.
          Every listing and every change is checked by an admin first.
        </p>
      </div>

      <form onSubmit={submit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4" noValidate>
        <h2 className="text-base font-semibold text-slate-900">{listingByProject[draft.projectId] ? 'Change a listing' : 'List a project'}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="listing-project" className="block text-sm font-medium text-slate-700 mb-1">Project</label>
            <select id="listing-project" value={draft.projectId} onChange={set('projectId')} className={fieldClass}>
              <option value="">Pick a published project</option>
              {projects.map((p) => <option key={p.id} value={String(p.id)}>{p.title}</option>)}
            </select>
            {projects.length === 0 ? (
              <p className="mt-1 text-xs text-slate-500">You need a published project with a ZIP file first.</p>
            ) : null}
          </div>
          <fieldset>
            <legend className="block text-sm font-medium text-slate-700 mb-1">Price</legend>
            <div className="flex gap-4 text-sm text-slate-700">
              <label className="flex items-center gap-2">
                <input type="radio" name="listing-type" value="free" checked={draft.listingType === 'free'} onChange={set('listingType')} /> Free
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="listing-type" value="paid" checked={draft.listingType === 'paid'} onChange={set('listingType')} /> Paid
              </label>
            </div>
          </fieldset>
          {draft.listingType === 'paid' ? (
            <div>
              <label htmlFor="listing-price" className="block text-sm font-medium text-slate-700 mb-1">Price in rupees</label>
              <input id="listing-price" inputMode="decimal" value={draft.price} onChange={set('price')} className={fieldClass}
                placeholder={config ? `At least ${config.min_price_paise / 100}` : ''} />
            </div>
          ) : <div />}
          <div>
            <label htmlFor="listing-category" className="block text-sm font-medium text-slate-700 mb-1">Category</label>
            <select id="listing-category" value={draft.category} onChange={set('category')} className={fieldClass}>
              <option value="">Pick a category</option>
              {(config?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="listing-license" className="block text-sm font-medium text-slate-700 mb-1">License</label>
            <select id="listing-license" value={draft.license} onChange={set('license')} className={fieldClass}>
              <option value="">Pick a license</option>
              {(config?.licenses || []).map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="listing-setup" className="block text-sm font-medium text-slate-700 mb-1">Setup steps</label>
            <textarea id="listing-setup" rows={4} maxLength={5000} value={draft.setupInstructions}
              onChange={set('setupInstructions')} className={fieldClass}
              placeholder="How to install and run the project" />
          </div>
        </div>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={draft.ownershipConfirmed} onChange={set('ownershipConfirmed')} className="mt-1" />
          I wrote this project and have the right to share or sell it.
        </label>
        {draft.listingType === 'paid' && config && !config.payments_ready ? (
          <p className="text-xs text-slate-500">Payments are not open yet. Paid listings show &quot;coming soon&quot; to buyers until they are.</p>
        ) : null}
        {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
        {notice ? <p role="status" className="text-sm text-emerald-700">{notice}</p> : null}
        <div className="flex gap-2">
          <Button type="submit" isLoading={saving}>Send for review</Button>
          {draft.projectId ? <Button variant="ghost" onClick={() => setDraft(EMPTY_DRAFT)}>Clear</Button> : null}
        </div>
      </form>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Your listings</h2>
        {listings.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing listed yet.</p>
        ) : (
          <ul className="divide-y divide-slate-200 bg-white rounded-2xl border border-slate-200">
            {listings.map((listing) => (
              <li key={listing.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{listing.project_title}</p>
                  <p className="text-xs text-slate-500">
                    {formatPrice(listing.listing_type, listing.price_paise)} · {listingStatusLabel(listing.status)} · {listing.order_count} {listing.order_count === 1 ? 'copy' : 'copies'} given out
                  </p>
                  {listing.reviewer_notes ? (
                    <p className="mt-1 text-xs text-amber-700">Admin note: {listing.reviewer_notes}</p>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => editListing(listing)}>Change</Button>
                  {listing.status !== 'delisted' ? (
                    <Button size="sm" variant="destructive" onClick={() => takeDown(listing)}>Take down</Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
