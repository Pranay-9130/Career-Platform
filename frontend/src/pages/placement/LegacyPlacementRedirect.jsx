import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';

/** Old /placement-cell links (notices, bookmarks) open the same page in the placement dashboard. */
export default function LegacyPlacementRedirect() {
  const { pathname, search } = useLocation();
  const tab = new URLSearchParams(search).get('tab');
  let to = pathname.replace(/^\/placement-cell/, '/placement');
  if (to === '/placement' && ['drives', 'students', 'changes'].includes(tab)) to = `/placement/${tab}`;
  return <Navigate to={to} replace />;
}
