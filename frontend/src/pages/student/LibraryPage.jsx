import React, { useEffect, useState } from 'react';
import { Download, Library } from 'lucide-react';
import Button from '@/components/common/Button';
import EmptyState from '@/components/common/EmptyState';
import ListingCard from '@/components/marketplace/ListingCard';
import useMarketplaceDownload from '@/components/marketplace/useMarketplaceDownload';
import { marketplaceService } from '@/services/marketplaceService';

export default function LibraryPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { download, downloadingId, downloadError } = useMarketplaceDownload();

  useEffect(() => {
    marketplaceService
      .getLibrary()
      .then((data) => setItems(Array.isArray(data) ? data : []))
      .catch(() => setError('Could not load your library.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">My library</h1>
        <p className="text-sm text-slate-600 mt-1">Projects you got from the marketplace. Download them any time.</p>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {downloadError && <p role="alert" className="text-sm text-red-600">{downloadError}</p>}
      {loading ? (
        <p className="text-sm text-slate-500">Loading...</p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Library}
          title="Your library is empty"
          text="Projects you add or buy from the marketplace show up here."
          action={{ to: '/marketplace', label: 'Browse the marketplace' }}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => (
            <ListingCard
              key={item.order_id}
              listing={item.listing}
              footer={(
                <Button size="sm" variant="outline" leftIcon={Download} className="mt-2"
                  isLoading={downloadingId === item.listing.project_id}
                  onClick={() => download(item.listing.project_id)}>
                  Download ZIP
                </Button>
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
}
