import React, { useEffect, useState } from 'react';
import Alert from '@/components/common/Alert';
import RosterManager from '@/components/placement/RosterManager';
import { campusService } from '@/services/campusService';
import { apiError } from '@/utils/institutions';
import { PageHead, panel } from './shared';

export default function PlacementImportPage() {
  const [colleges, setColleges] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    campusService.college()
      .then((data) => setColleges(Array.isArray(data) ? data : []))
      .catch((err) => setError(apiError(err, 'Could not load college roster settings.')));
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-12">
      <PageHead
        title="Bulk Student Import"
        note="Upload authorized student rosters, filter by cohort, and export scoped lists for your college."
      />
      {error && <Alert variant="error">{error}</Alert>}
      {colleges && colleges.map((college) => (
        college.roster_enabled ? (
          <RosterManager key={college.id} collegeId={college.id} />
        ) : (
          <section key={college.id} className={`${panel} p-5 text-sm text-slate-600`}>
            Authorized student roster import is not enabled for <strong>{college.name}</strong>. Ask a platform admin to enable roster mode if your college uses bulk imports.
          </section>
        )
      ))}
    </div>
  );
}
