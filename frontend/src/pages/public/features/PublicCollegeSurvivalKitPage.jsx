import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck2, GraduationCap, ShieldCheck, IndianRupee, Percent, ArrowRight } from 'lucide-react';
import FeatureExplainer from '@/components/layout/FeatureExplainer';
import Section from '@/components/layout/Section';

const CALCULATORS = [
  {
    name: 'Attendance Calculator',
    text: 'See your attendance and how many classes you need to reach your target.',
    link: '/college-survival-kit/attendance',
    icon: CalendarCheck2,
  },
  {
    name: 'CGPA / SGPA Calculator',
    text: 'Work out your SGPA for a semester and your overall CGPA.',
    link: '/college-survival-kit/cgpa',
    icon: GraduationCap,
  },
  {
    name: 'Placement Eligibility',
    text: 'Check if your marks and backlogs meet a company\'s criteria.',
    link: '/college-survival-kit/placement-eligibility',
    icon: ShieldCheck,
  },
  {
    name: 'CTC to In-Hand Salary',
    text: 'Estimate the monthly take-home pay from a job offer.',
    link: '/college-survival-kit/salary',
    icon: IndianRupee,
  },
  {
    name: 'Marks and Percentage',
    text: 'Convert marks to percentage and CGPA to percentage.',
    link: '/college-survival-kit/marks',
    icon: Percent,
  },
];

export default function PublicCollegeSurvivalKitPage() {
  return (
    <FeatureExplainer
      seo={{
        title: 'College Survival Kit | Attendance, CGPA and Salary Calculators | AspirePath',
        description: 'Free calculators for students: attendance, CGPA and SGPA, placement eligibility, CTC to in-hand salary, and marks percentage.',
        path: '/features/college-survival-kit',
      }}
      name="College Survival Kit"
      intro="Your college life, simplified. Five free calculators for attendance, grades, eligibility and salary."
      appRoute="/college-survival-kit"
      ctaLabel="Open the kit"
      isPublicTool
      steps={[
        { title: 'Pick a calculator', text: 'Choose the one you need from the list below.' },
        { title: 'Enter your numbers', text: 'Everything is worked out in your browser.' },
        { title: 'Get the answer', text: 'See the result straight away, with a short explanation.' },
      ]}
      benefits={[
        'No sign up needed',
        'Nothing you type is saved or sent anywhere',
        'Made for Indian college grading systems',
        'Works on your phone',
      ]}
      extra={
        <Section title="The calculators">
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {CALCULATORS.map((calc) => (
              <li key={calc.link}>
                <Link
                  to={calc.link}
                  className="group flex h-full flex-col p-5 bg-white rounded-card border border-slate-200 hover:border-brand-light focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                >
                  <calc.icon className="w-6 h-6 text-brand-primary" aria-hidden="true" />
                  <span className="mt-3 text-base font-semibold text-slate-900">{calc.name}</span>
                  <span className="mt-1 text-sm text-slate-600 flex-1">{calc.text}</span>
                  <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary">
                    Open
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      }
    />
  );
}
