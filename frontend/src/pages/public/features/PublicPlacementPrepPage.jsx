import React from 'react';
import FeatureExplainer from '@/components/layout/FeatureExplainer';

export default function PublicPlacementPrepPage() {
  return (
    <FeatureExplainer
      seo={{
        title: 'Placement Preparation | Interview Questions and Guides | AspirePath',
        description: 'Practise common technical interview questions by role and topic, and download PDF guides to study offline.',
        path: '/features/placement-preparation',
      }}
      name="Placement Preparation"
      intro="Practise common interview questions for your role and download guides to study offline."
      appRoute="/placement-preparation"
      ctaLabel="Start practising"
      steps={[
        { title: 'Pick your role', text: 'Choose the job role you are preparing for.' },
        { title: 'Pick a topic', text: 'Questions are grouped by topic so you can go one at a time.' },
        { title: 'Study and download', text: 'Read in the browser or download the PDF guide.' },
      ]}
      benefits={[
        'Interview questions grouped by role and topic',
        'PDF guides you can read on your phone or offline',
        'New material added by the AspirePath team over time',
        'Works on mobile and desktop',
      ]}
      nextStepId="apply"
    />
  );
}
