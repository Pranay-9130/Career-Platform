import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { LinkButton } from '@/components/common';
import { useAuth } from '@/context/AuthContext';
import SEO from '@/components/common/SEO';
import { getBreadcrumbListSchema } from '@/utils/seoSchemas';
import PageHeader from './PageHeader';
import Section from './Section';
import NextStepCard from './NextStepCard';

/**
 * Shared layout for the public /features/* explainer pages.
 * What it does, how it works in 3 steps, what you get, one button. No sample scores.
 *
 * `appRoute` is where the tool lives. Signed-out visitors are sent to sign up first and
 * then straight to the tool (?redirect=). Set `isPublicTool` when no account is needed.
 */
export default function FeatureExplainer({
  seo,
  name,
  intro,
  steps,
  benefits,
  appRoute,
  ctaLabel,
  isPublicTool = false,
  note,
  extra,
  nextStepId,
}) {
  const { isAuthenticated } = useAuth();
  const canOpen = isAuthenticated || isPublicTool;
  const primaryTo = canOpen ? appRoute : `/register?redirect=${encodeURIComponent(appRoute)}`;
  const loginTo = `/login?redirect=${encodeURIComponent(appRoute)}`;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-14">
      <SEO
        title={seo.title}
        description={seo.description}
        canonical={seo.path}
        schema={getBreadcrumbListSchema([
          { name: 'Home', path: '/' },
          { name, path: seo.path },
        ])}
      />

      <PageHeader
        title={name}
        subtitle={intro}
        actions={
          <>
            <LinkButton to={primaryTo} size="lg" rightIcon={ArrowRight}>
              {canOpen ? ctaLabel : `${ctaLabel}, it's free`}
            </LinkButton>
          </>
        }
      >
        {!canOpen ? (
          <p className="text-sm text-slate-600">
            Already have an account?{' '}
            <Link to={loginTo} className="font-semibold text-brand-primary hover:underline">
              Log in
            </Link>
          </p>
        ) : null}
      </PageHeader>

      <Section title="How it works">
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {steps.map((step, index) => (
            <li key={step.title} className="p-5 bg-white rounded-card border border-slate-200">
              <span className="flex items-center justify-center w-8 h-8 rounded-full bg-brand-veryLight text-brand-primary text-sm font-bold">
                {index + 1}
              </span>
              <h3 className="mt-3 text-base font-semibold text-slate-900">{step.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="What you get">
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-4xl">
          {benefits.map((benefit) => (
            <li key={benefit} className="flex items-start gap-3 text-sm sm:text-base text-slate-700">
              <Check className="w-5 h-5 text-brand-success shrink-0 mt-0.5" aria-hidden="true" />
              {benefit}
            </li>
          ))}
        </ul>
        {note ? <p className="mt-5 text-sm text-slate-500 max-w-3xl">{note}</p> : null}
      </Section>

      {extra}

      {nextStepId ? <NextStepCard stepId={nextStepId} isAuthenticated={isAuthenticated} label="After this" /> : null}
    </div>
  );
}
