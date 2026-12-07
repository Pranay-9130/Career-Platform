import React from 'react';
import { ArrowRight, Check, ChevronDown, Plus, UploadCloud } from 'lucide-react';
import Button from '@/components/common/Button';
import { formatMatchPercentage } from '@/utils/skillIntelligence';

const skillName = (s) => s?.skill_name || s?.name || (typeof s === 'string' ? s : '');

function SkillList({ title, count, marker, items, empty, renderNote }) {
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <span className="text-sm text-slate-500">{count}</span>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {items.map((item, idx) => (
            <li
              key={`${skillName(item)}-${idx}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800"
            >
              {marker}
              <span>{skillName(item)}</span>
              {renderNote ? renderNote(item) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function OverviewPanel({
  gapData,
  profileSkillCount,
  suggestedRoles = [],
  currentRole,
  savingRole,
  onSwitchRole,
  onScanResume,
  onAddSkills,
  onOpenRoadmap,
}) {
  const matched = gapData?.matched_skills || [];
  const missing = gapData?.missing_skills || [];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-6" aria-label="Your skills for this role">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 md:gap-8">
          <SkillList
            title="You have"
            count={matched.length}
            marker={<Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />}
            items={matched}
            empty="None of this role's skills are on your profile yet. Add your skills or scan your resume."
          />
          <SkillList
            title="To learn"
            count={missing.length}
            marker={<span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />}
            items={missing}
            empty="You have every skill this role lists."
            renderNote={(item) => (item?.is_essential ? <span className="text-xs text-slate-500">must-have</span> : null)}
          />
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-600">
            Worked out from the {profileSkillCount} {profileSkillCount === 1 ? 'skill' : 'skills'} on your profile.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" leftIcon={UploadCloud} onClick={onScanResume}>
              Scan a resume
            </Button>
            <Button variant="outline" size="sm" leftIcon={Plus} onClick={onAddSkills}>
              Add skills
            </Button>
          </div>
        </div>

        <details className="group rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
          <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-slate-800">
            How the match is worked out
            <ChevronDown className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="mt-2 space-y-2">
            <p>
              Each skill the role needs has a weight, and must-have skills weigh more. Your match is the weight of the
              skills you have, divided by the weight of all the skills the role needs.
            </p>
            <p className="text-slate-500">
              {gapData?.disclaimer || 'The match is a guide to what to learn next. It is not a hiring decision.'}
            </p>
          </div>
        </details>
      </section>

      {suggestedRoles.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="fit-roles-heading">
          <h3 id="fit-roles-heading" className="text-base font-semibold text-slate-900">
            Roles that fit your skills
          </h3>
          <p className="mt-1 text-sm text-slate-600">Worked out from the skills on your profile.</p>
          <ul className="mt-4 divide-y divide-slate-100">
            {suggestedRoles.slice(0, 3).map((item) => {
              const isCurrent = currentRole === item.role_title;
              return (
                <li key={item.role_title} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{item.role_title}</p>
                    <p className="text-sm text-slate-500">
                      {formatMatchPercentage(item.match_percentage)} match, {item.matched_skills_count} of{' '}
                      {item.total_role_skills} skills
                      {item.missing_essential_skills?.length
                        ? `. Next to learn: ${item.missing_essential_skills.slice(0, 3).join(', ')}`
                        : ''}
                    </p>
                  </div>
                  {isCurrent ? (
                    <span className="inline-flex items-center gap-1 text-sm font-medium text-brand-primary">
                      <Check className="h-4 w-4" aria-hidden="true" /> Your role
                    </span>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => onSwitchRole(item.role_title)} disabled={savingRole}>
                      Switch to this role
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {missing.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <p className="text-sm text-slate-700">
            Your roadmap puts the {missing.length} skills to learn in a sensible order.
          </p>
          <Button variant="primary" size="sm" rightIcon={ArrowRight} onClick={onOpenRoadmap}>
            Open my roadmap
          </Button>
        </div>
      )}
    </div>
  );
}
