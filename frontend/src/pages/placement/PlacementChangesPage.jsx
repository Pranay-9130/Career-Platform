import React from 'react';
import { useOutletContext } from 'react-router-dom';
import { ChangeList, PageHead } from './shared';

export default function PlacementChangesPage() {
  const { refreshOverview } = useOutletContext() || {};
  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-12">
      <PageHead
        title="Detail changes"
        note="Students who edit a verified detail send it here. Approve it, or reject it with a reason the student sees."
      />
      <ChangeList onDone={refreshOverview} />
    </div>
  );
}
