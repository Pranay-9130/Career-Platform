import React, { useState } from 'react';

/**
 * Company logo for job cards and job pages. When there is no logo, or the image
 * fails to load (dead link, blocked host), it shows the first two letters of the
 * company name instead of the browser's broken-image icon.
 */
export default function CompanyLogo({ src, name, className = '', ...imgProps }) {
  const [failedSrc, setFailedSrc] = useState('');

  if (!src || failedSrc === src) {
    return <>{(name || '').trim().slice(0, 2).toUpperCase()}</>;
  }

  return (
    <img
      src={src}
      alt={name || ''}
      className={className}
      onError={() => setFailedSrc(src)}
      {...imgProps}
    />
  );
}
