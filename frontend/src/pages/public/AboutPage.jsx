import React from 'react';
import { ArrowRight, Mail, Users } from 'lucide-react';
import { LinkButton } from '@/components/common';
import { PageHeader, Section, JourneyStrip } from '@/components/layout';
import { useAuth } from '@/context/AuthContext';
import SEO from '@/components/common/SEO';
import { getOrganizationSchema, getBreadcrumbListSchema } from '@/utils/seoSchemas';
import { getDashboardPath } from '@/utils/navigation';

const VALUES = [
  {
    title: 'Free for students',
    text: 'Every tool on AspirePath is free to use.',
  },
  {
    title: 'Honest scores',
    text: 'Scores are estimates to guide you. They never promise a job.',
  },
  {
    title: 'Your data stays yours',
    text: 'Your resume, projects and progress are only used to help you.',
  },
];

export default function AboutPage() {
  const { isAuthenticated, user } = useAuth();

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-14">
      <SEO
        title="About AspirePath | Mission and how it works"
        description="AspirePath brings career guidance, skill checks, resume checks, interview prep, student projects and jobs together in five simple steps."
        canonical="/about"
        schema={[
          getOrganizationSchema(),
          getBreadcrumbListSchema([
            { name: 'Home', path: '/' },
            { name: 'About', path: '/about' },
          ]),
        ]}
      />

      <PageHeader
        title="About AspirePath"
        subtitle="We help students go from their first project to their first job."
        actions={
          <LinkButton to={isAuthenticated ? getDashboardPath(user) : '/register'} rightIcon={ArrowRight}>
            {isAuthenticated ? 'Go to dashboard' : 'Get started free'}
          </LinkButton>
        }
      />

      <Section title="Why we built it">
        <div className="max-w-3xl space-y-3 text-base text-slate-700 leading-relaxed">
          <p>
            Placement preparation is spread across many websites, PDFs and group chats. Students lose time working out
            what to do first.
          </p>
          <p>
            AspirePath puts the main tools in one place and lines them up in a simple order, so you always know your
            next step.
          </p>
        </div>
      </Section>

      <Section title="The five steps" subtitle="Every tool on AspirePath fits into one of these steps.">
        <JourneyStrip isAuthenticated={isAuthenticated} />
      </Section>

      <Section title="What we care about">
        <ul className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {VALUES.map((value) => (
            <li key={value.title} className="p-5 bg-white rounded-card border border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">{value.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{value.text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Colleges and placement cells">
        <div className="flex flex-col md:flex-row md:items-center gap-5 p-6 bg-white rounded-card border border-brand-border">
          <Users className="w-8 h-8 text-brand-primary shrink-0" aria-hidden="true" />
          <p className="flex-1 text-sm sm:text-base text-slate-700">
            Want AspirePath for your students? Tell us about your college and we will get in touch.
          </p>
          <div className="flex flex-wrap gap-3">
            <LinkButton to="/contact" variant="outline" leftIcon={Mail}>
              Contact us
            </LinkButton>
          </div>
        </div>
      </Section>
    </div>
  );
}
