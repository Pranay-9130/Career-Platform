import React from 'react';
import FeatureExplainer from '@/components/layout/FeatureExplainer';

export default function PublicAtsAnalyzerPage() {
  return (
    <FeatureExplainer
      seo={{
        title: 'ATS Resume Analyzer | AspirePath',
        description: 'Upload your resume and get an ATS score, missing keywords and clear tips to improve it. Free for students.',
        path: '/features/ats-analyzer',
      }}
      name="ATS Resume Analyzer"
      intro="Upload your resume and get clear tips to improve it before you apply."
      appRoute="/ats-analyzer"
      ctaLabel="Check my resume"
      steps={[
        { title: 'Upload your resume', text: 'Add your resume as a PDF or Word file.' },
        { title: 'Pick a check', text: 'Run a general health check, or paste a job description to compare.' },
        { title: 'Fix and re-check', text: 'Follow the tips, update your resume and scan again.' },
      ]}
      benefits={[
        'A score out of 100 for how well your resume reads in hiring software',
        'Keywords you have and keywords you are missing',
        'Section by section tips you can act on',
        'Better wording suggestions for your bullet points',
      ]}
      note="The score is an estimate to guide you. It does not guarantee a shortlist or a job."
      nextStepId="apply"
    />
  );
}
