import React from 'react';
import DriveMockTestsPanel from '@/components/placement/DriveMockTestsPanel';
import { PageHead } from './shared';

export default function PlacementMockTestsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-12">
      <PageHead
        title="Mock tests"
        note="Standalone mock tests for your college. Drive-linked mock tests also appear inside each drive."
      />
      <DriveMockTestsPanel />
    </div>
  );
}
