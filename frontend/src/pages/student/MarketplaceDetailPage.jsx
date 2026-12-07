import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download } from 'lucide-react';
import Button from '@/components/common/Button';
import useMarketplaceDownload from '@/components/marketplace/useMarketplaceDownload';
import { useAuth } from '@/context/AuthContext';
import { marketplaceService } from '@/services/marketplaceService';
import { errorMessage, formatPrice, listingStatusLabel } from '@/utils/marketplace';

export default function MarketplaceDetailPage() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const [listing, setListing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  const { download, downloadingId, downloadError } = useMarketplaceDownload();

  useEffect(() => {
    let active = true;
    setLoading(true);
    marketplaceService
      .getListing(projectId)
      .then((data) => active && setListing(data))
      .catch((err) => active && setError(errorMessage(err, 'This project is not in the marketplace.')))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [projectId]);

  const claim = async () => {
    setWorking(true);
    setNotice('');
    try {
      await marketplaceService.claim(projectId);
      setListing((prev) => ({ ...prev, has_access: true }));
      setNotice('Added to your library.');
    } catch (err) {
      setNotice(errorMessage(err, 'Could not add this project. Try again.'));
    } finally {
      setWorking(false);
    }
  };

  const buy = async () => {
    setWorking(true);
    setNotice('');
    try {
      await marketplaceService.buy(projectId);
    } catch (err) {
      setNotice(errorMessage(err, 'Payments are coming soon.'));
    } finally {
      setWorking(false);
    }
  };

  if (loading) return <p className="max-w-3xl mx-auto text-sm text-slate-500">Loading...</p>;
  if (error || !listing) {
    return (
      <div className="max-w-3xl mx-auto space-y-3">
        <p role="alert" className="text-sm text-red-600">{error || 'This project is not in the marketplace.'}</p>
        <Link to="/marketplace" className="text-sm text-blue-700 hover:underline">Back to the marketplace</Link>
      </div>
    );
  }

  const isSeller = user?.id === listing.seller_id;
  const isFree = listing.listing_type === 'free';

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-12">
      <Link to="/marketplace" className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-blue-700">
        <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Marketplace
      </Link>

      {listing.cover_image_url ? (
        <img src={listing.cover_image_url} alt="" className="w-full max-h-72 object-cover rounded-2xl bg-slate-100" />
      ) : null}

      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{listing.project_title}</h1>
          {listing.seller_name ? <p className="text-sm text-slate-600 mt-1">By {listing.seller_name}</p> : null}
          {listing.status !== 'live' ? (
            <p className="mt-2 text-sm text-amber-700">{listingStatusLabel(listing.status)}</p>
          ) : null}
        </div>
        <div className="sm:text-right space-y-2">
          <p className="text-2xl font-semibold text-slate-900">{formatPrice(listing.listing_type, listing.price_paise)}</p>
          {listing.has_access ? (
            <Button leftIcon={Download} isLoading={downloadingId === listing.project_id}
              onClick={() => download(listing.project_id)}>Download ZIP</Button>
          ) : isSeller ? null : isFree ? (
            <Button isLoading={working} onClick={claim}>Add to my library</Button>
          ) : (
            <Button isLoading={working} onClick={buy}>Buy</Button>
          )}
        </div>
      </div>

      {notice ? <p role="status" className="text-sm text-slate-700">{notice}</p> : null}
      {downloadError ? <p role="alert" className="text-sm text-red-600">{downloadError}</p> : null}

      {listing.short_description ? <p className="text-slate-700">{listing.short_description}</p> : null}

      <dl className="grid grid-cols-2 gap-4 bg-white rounded-2xl border border-slate-200 p-4 text-sm">
        <div>
          <dt className="text-slate-500">Category</dt>
          <dd className="font-medium text-slate-900">{listing.category}</dd>
        </div>
        <div>
          <dt className="text-slate-500">License</dt>
          <dd className="font-medium text-slate-900">{listing.license}</dd>
        </div>
        {listing.tech_stack?.length ? (
          <div className="col-span-2">
            <dt className="text-slate-500">Built with</dt>
            <dd className="font-medium text-slate-900">{listing.tech_stack.join(', ')}</dd>
          </div>
        ) : null}
      </dl>

      {listing.setup_instructions ? (
        <section>
          <h2 className="text-base font-semibold text-slate-900">How to set it up</h2>
          <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{listing.setup_instructions}</p>
        </section>
      ) : null}

      <p className="text-xs text-slate-500">
        See the full project page: <Link to={`/projects/${listing.project_slug}`} className="text-blue-700 hover:underline">{listing.project_title}</Link>
      </p>
    </div>
  );
}
