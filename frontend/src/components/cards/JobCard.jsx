import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, MapPin, DollarSign, Calendar, Bookmark, ArrowRight, Briefcase, GraduationCap } from 'lucide-react';
import { Card, Badge, Button } from '@/components/common';

import { formatSalary, formatDeadline, formatApplicationWindow, cleanExperience } from '@/utils/jobHelpers';
import { useAuth } from '@/context/AuthContext';

export default function JobCard({
  id = '1',
  slug,
  title,
  role = 'Software Engineer',
  companyName,
  company_name,
  companyLogo,
  company_logo_url,
  jobType,
  job_type = 'Full-time',
  workMode,
  work_mode = 'Remote',
  location = 'Remote',
  salary,
  stipend_or_salary = '',
  skills,
  skills_required = [],
  eligible_batches = [],
  eligibleBatches = [],
  candidate_type,
  candidateType,
  eligible_qualifications = [],
  eligibleQualifications = [],
  experience_requirements,
  experienceRequirements,
  application_start_date,
  applicationStartDate,
  deadline,
  apply_url,
  is_featured = false,
  isVerified = true,
  onSave,
  onSelect,
  isSaved: initialSaved = false,
}) {
  const displayTitle = title || role;
  const displayCompany = companyName || company_name || 'Acme Tech';
  const displayLogo = companyLogo || company_logo_url;
  const displayType = jobType || job_type;
  const displayMode = workMode || work_mode;
  const formattedSalary = formatSalary(salary || stipend_or_salary);
  const windowInfo = formatApplicationWindow(application_start_date || applicationStartDate, deadline);
  const deadlineInfo = windowInfo.deadline;
  const displaySkills = skills || skills_required || [];
  const displayBatches = Array.isArray(eligible_batches) && eligible_batches.length ? eligible_batches : (Array.isArray(eligibleBatches) ? eligibleBatches : []);
  const displayCandidateType = candidate_type || candidateType || null;
  const displayExperience = cleanExperience(experience_requirements || experienceRequirements) || null;
  const displayQualifications = Array.isArray(eligible_qualifications) && eligible_qualifications.length ? eligible_qualifications : (Array.isArray(eligibleQualifications) ? eligibleQualifications : []);
  const [saved, setSaved] = useState(initialSaved);
  const { isAuthenticated } = useAuth();
  const detailsTarget = isAuthenticated ? `/jobs/${id}` : '/login';
  const detailsState = isAuthenticated ? undefined : { from: `/jobs/${id}` };

  const handleSaveToggle = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setSaved(!saved);
    if (onSave) onSave(!saved);
  };

  return (
    <Card hoverable className="flex flex-col justify-between h-full group">
      <div>
        {/* Top: Company info & bookmark */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-veryLight border border-brand-border flex items-center justify-center text-brand-primary font-bold text-sm shrink-0 overflow-hidden">
              {displayLogo ? (
                <img
                  src={displayLogo}
                  alt={displayCompany}
                  width="40"
                  height="40"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-contain p-1 rounded-xl"
                />
              ) : (
                displayCompany.slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                <span>{displayCompany}</span>
                {isVerified && (
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-success" title="Verified employer" />
                )}
                {is_featured && (
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-amber-100 text-amber-800">
                    Featured
                  </span>
                )}
              </div>
              <h3 className="font-display font-bold text-sm sm:text-base text-brand-text group-hover:text-brand-primary transition-colors line-clamp-1">
                <Link to={detailsTarget} state={detailsState}>{displayTitle}</Link>
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSaveToggle}
            aria-label={saved ? 'Remove saved job' : 'Save job'}
            className="p-1.5 rounded-lg text-slate-500 hover:text-brand-primary hover:bg-brand-veryLight transition-colors"
          >
            <Bookmark className={`w-4 h-4 ${saved ? 'fill-brand-primary text-brand-primary' : ''}`} />
          </button>
        </div>

        {/* Badges: Type & Work Mode & Optional Salary */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <Badge variant={displayType === 'Internship' ? 'cyan' : 'primary'} size="sm">
            {displayType}
          </Badge>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
            {displayMode}
          </span>
          {formattedSalary && (
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/70">
              {formattedSalary}
            </span>
          )}
        </div>

        {/* Location & Application Window */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-brand-muted mb-4">
          <span className="flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-slate-400" />
            {location}
          </span>
          {windowInfo.isUpcoming ? (
            <span className="flex items-center gap-1 text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
              <Calendar className="w-3.5 h-3.5 text-amber-600" />
              {windowInfo.start.text}
            </span>
          ) : (
            <span className={`flex items-center gap-1 ${deadlineInfo.isExpired ? 'text-red-600 font-semibold' : ''}`}>
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              {deadlineInfo.text}
            </span>
          )}
        </div>

        {/* Skills Required */}
        <div className="flex flex-wrap gap-1.5 mb-4">
          {displaySkills.slice(0, 4).map((skill) => (
            <span
              key={skill}
              className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-brand-border"
            >
              {skill}
            </span>
          ))}
          {displaySkills.length > 4 && (
            <span className="text-[11px] text-slate-500 self-center">
              +{displaySkills.length - 4} more
            </span>
          )}
        </div>

        {/* Compact Candidate Eligibility */}
        {displayBatches.length > 0 || displayCandidateType || displayExperience || displayQualifications.length > 0 ? (
          <div className="mb-4 p-2.5 rounded-lg bg-slate-50/90 border border-slate-200/80 text-[11px] space-y-1">
            <div className="font-semibold text-slate-700 flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-brand-primary shrink-0" />
              <span>Eligibility</span>
            </div>
            <div className="space-y-0.5 text-slate-600 pl-5">
              {displayBatches.length > 0 && (
                <div className="truncate">
                  <span className="text-slate-500">Eligible Batches: </span>
                  <span className="font-medium text-slate-800">{displayBatches.join(', ')}</span>
                </div>
              )}
              {displayCandidateType && (
                <div className="truncate">
                  <span className="text-slate-500">Candidate Type: </span>
                  <span className="font-medium text-slate-800">{displayCandidateType}</span>
                </div>
              )}
              {displayExperience && (
                <div className="truncate">
                  <span className="text-slate-500">Experience: </span>
                  <span className="font-medium text-slate-800">{displayExperience}</span>
                </div>
              )}
              {displayQualifications.length > 0 && (
                <div className="truncate">
                  <span className="text-slate-500">Qualifications: </span>
                  <span className="font-medium text-slate-800">{displayQualifications.join(', ')}</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mb-4 px-2.5 py-1 rounded-md bg-slate-50/50 border border-dashed border-slate-200 text-[10px] text-slate-500 flex items-center gap-1.5">
            <GraduationCap className="w-3 h-3 text-slate-400 shrink-0" />
            <span>Eligibility: Not Specified</span>
          </div>
        )}
      </div>

      {/* Footer: View action */}
      <div className="pt-3 border-t border-brand-border flex items-center justify-between">
        <span className="text-[11px] text-brand-muted">Easy apply available</span>
        <Link to={detailsTarget} state={detailsState}>
          <Button size="sm" variant="secondary" rightIcon={ArrowRight} className="text-xs py-1 px-3">
            View Details
          </Button>
        </Link>
      </div>
    </Card>
  );
}
