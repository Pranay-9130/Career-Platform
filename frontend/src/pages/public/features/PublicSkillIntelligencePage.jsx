import React from 'react';
import FeatureExplainer from '@/components/layout/FeatureExplainer';

export default function PublicSkillIntelligencePage() {
  return (
    <FeatureExplainer
      seo={{
        title: 'Skill Intelligence | AspirePath',
        description: 'Pick a job role and see which skills you already have, which you are missing, and what to learn next.',
        path: '/features/skill-intelligence',
      }}
      name="Skill Intelligence"
      intro="Pick a job role and see which skills you already have and which you still need."
      appRoute="/skill-intelligence"
      ctaLabel="Check my skills"
      steps={[
        { title: 'Choose a role', text: 'For example Frontend Developer, Data Analyst or Python Developer.' },
        { title: 'Add your skills', text: 'Pick them yourself or let us read them from your resume.' },
        { title: 'See your gaps', text: 'Get a match score and a list of skills to learn next.' },
      ]}
      benefits={[
        'A match score for the role you want',
        'Skills you already have, and skills to learn',
        'Learning steps in a sensible order, with free resources',
        'Project ideas that use the skills you are missing',
      ]}
      note="The match score is worked out from the skills each role needs. It is a guide, not a hiring decision."
      nextStepId="build"
    />
  );
}
