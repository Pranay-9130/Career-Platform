import { useState } from 'react';
import api from '@/services/api';
import { marketplaceService } from '@/services/marketplaceService';
import { downloadHref, errorMessage } from '@/utils/marketplace';

/** Ask for a short-lived link, then let the browser download the ZIP. */
export default function useMarketplaceDownload() {
  const [downloadingId, setDownloadingId] = useState(null);
  const [downloadError, setDownloadError] = useState('');

  const download = async (projectId) => {
    setDownloadingId(projectId);
    setDownloadError('');
    try {
      const { url } = await marketplaceService.getDownloadLink(projectId);
      window.location.assign(downloadHref(url, api.defaults.baseURL));
    } catch (error) {
      setDownloadError(errorMessage(error, 'Could not start the download. Try again.'));
    } finally {
      setDownloadingId(null);
    }
  };

  return { download, downloadingId, downloadError };
}
