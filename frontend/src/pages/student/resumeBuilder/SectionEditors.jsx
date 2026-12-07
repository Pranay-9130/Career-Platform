import React, { useId, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import { Button, Input, Textarea } from '@/components/common';
import {
  LIMITS,
  SECTION_TITLES,
  addBullet,
  addItem,
  addSkills,
  canAdd,
  moveBullet,
  moveItem,
  moveSection,
  removeBullet,
  removeItem,
  removeSkill,
  updateBullet,
  updateItem,
} from '@/utils/resumeDocument';

const iconBtn =
  'inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 disabled:opacity-30 disabled:pointer-events-none';

function IconButton({ label, icon: Icon, className = '', ...props }) {
  return (
    <button type="button" aria-label={label} title={label} className={`${iconBtn} ${className}`} {...props}>
      <Icon className="w-4 h-4" aria-hidden="true" />
    </button>
  );
}

function MoveControls({ index, count, onMove, noun }) {
  return (
    <>
      <IconButton label={`Move ${noun} up`} icon={ArrowUp} disabled={index === 0} onClick={() => onMove(-1)} />
      <IconButton label={`Move ${noun} down`} icon={ArrowDown} disabled={index === count - 1} onClick={() => onMove(1)} />
    </>
  );
}

// Field layout for each list section. `wide` fields take the full row.
const FIELDS = {
  education: [
    { key: 'institution', label: 'School or college', max: 200, placeholder: 'JNTU Hyderabad' },
    { key: 'degree', label: 'Degree', max: 200, placeholder: 'B.Tech in Computer Science' },
    { key: 'location', label: 'Location', max: 120 },
    { key: 'gpa', label: 'GPA or percentage', max: 20, placeholder: '8.7' },
    { key: 'start_date', label: 'Start', max: 40, placeholder: '2022' },
    { key: 'end_date', label: 'End', max: 40, placeholder: '2026 or Expected 2026' },
    { key: 'highlights', label: 'Coursework or achievements', max: 1000, wide: true, area: true },
  ],
  experience: [
    { key: 'role', label: 'Role', max: 200, placeholder: 'Software Intern' },
    { key: 'company', label: 'Company', max: 200 },
    { key: 'location', label: 'Location', max: 120, placeholder: 'Remote' },
    { key: 'start_date', label: 'Start', max: 40, placeholder: 'May 2025' },
    { key: 'end_date', label: 'End', max: 40, placeholder: 'Jul 2025' },
  ],
  internships: [
    { key: 'role', label: 'Role', max: 200, placeholder: 'Data Analyst Intern' },
    { key: 'company', label: 'Company', max: 200 },
    { key: 'location', label: 'Location', max: 120, placeholder: 'Bengaluru or Remote' },
    { key: 'start_date', label: 'Start', max: 40, placeholder: 'May 2025' },
    { key: 'end_date', label: 'End', max: 40, placeholder: 'Jul 2025' },
  ],
  projects: [
    { key: 'name', label: 'Project name', max: 200 },
    { key: 'tech_stack', label: 'Tech used', max: 300, placeholder: 'React, FastAPI, PostgreSQL' },
    { key: 'link', label: 'Link', max: 300, wide: true, placeholder: 'github.com/you/project' },
  ],
  certifications: [
    { key: 'name', label: 'Certificate', max: 200 },
    { key: 'issuer', label: 'Issued by', max: 200 },
    { key: 'date', label: 'Date', max: 40 },
    { key: 'link', label: 'Link', max: 300 },
  ],
  achievements: [
    { key: 'title', label: 'Achievement', max: 200, placeholder: 'Smart India Hackathon finalist' },
    { key: 'date', label: 'Date', max: 40, placeholder: '2025' },
    { key: 'details', label: 'Details', max: 1000, wide: true, area: true, placeholder: 'Top 5 of 300 teams.' },
  ],
};

const HAS_CURRENT = new Set(['experience', 'internships']);
const HAS_BULLETS = new Set(['experience', 'internships', 'projects']);

const ITEM_NOUN = {
  education: 'education',
  experience: 'experience',
  internships: 'internship',
  projects: 'project',
  certifications: 'certificate',
  achievements: 'achievement',
};

const ADD_LABEL = {
  education: 'Add education',
  experience: 'Add experience',
  internships: 'Add internship',
  projects: 'Add project',
  certifications: 'Add certificate',
  achievements: 'Add achievement',
};

const SECTION_HELP = {
  summary: 'Two or three lines on who you are and what you are looking for.',
  education: 'Most recent first.',
  experience: 'Jobs and volunteer roles. Start bullets with a verb and add numbers where you can.',
  internships: 'Internships and training roles. Say what you worked on and the result.',
  projects: 'Say what you built, the tech you used and the result.',
  skills: 'Type a skill and press Enter. Separate several with commas. They are grouped for you.',
  certifications: 'Courses and certificates with the issuer.',
  achievements: 'Awards, hackathons, ranks and scholarships.',
};

function itemTitle(section, item) {
  switch (section) {
    case 'education':
      return item.degree || item.institution;
    case 'experience':
    case 'internships':
      return [item.role, item.company].filter(Boolean).join(', ');
    case 'achievements':
      return item.title;
    default:
      return item.name;
  }
}

function Bullets({ section, index, item, onChange, resume }) {
  const bullets = item.bullets || [];
  return (
    <div className="sm:col-span-2">
      <p className="block text-xs font-semibold text-brand-text mb-1.5">Bullet points</p>
      <ul className="space-y-2">
        {bullets.map((b, bi) => (
          // eslint-disable-next-line react/no-array-index-key
          <li key={bi} className="flex items-start gap-1">
            <span aria-hidden="true" className="pt-2.5 pr-1 text-slate-500">•</span>
            <Textarea
              rows={2}
              value={b}
              maxLength={LIMITS.bullet}
              aria-label={`Bullet ${bi + 1}`}
              placeholder="Built a REST API that cut response time by 40%."
              onChange={(e) => onChange(updateBullet(resume, section, index, bi, e.target.value))}
              className="!py-2 resize-y"
            />
            <div className="flex flex-col">
              <MoveControls
                noun="bullet"
                index={bi}
                count={bullets.length}
                onMove={(d) => onChange(moveBullet(resume, section, index, bi, d))}
              />
            </div>
            <IconButton
              label="Remove bullet"
              icon={X}
              onClick={() => onChange(removeBullet(resume, section, index, bi))}
            />
          </li>
        ))}
      </ul>
      {bullets.length < LIMITS.bullets ? (
        <Button
          variant="ghost"
          size="sm"
          leftIcon={Plus}
          className="mt-2"
          onClick={() => onChange(addBullet(resume, section, index))}
        >
          Add bullet
        </Button>
      ) : (
        <p className="mt-2 text-xs text-brand-muted">Up to {LIMITS.bullets} bullets per entry.</p>
      )}
    </div>
  );
}

function ItemCard({ section, item, index, count, resume, onChange }) {
  const uid = useId();
  const title = itemTitle(section, item) || `New ${ITEM_NOUN[section]}`;
  const set = (patch) => onChange(updateItem(resume, section, index, patch));

  return (
    <li className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-1 border-b border-slate-100 px-3 py-2">
        <p className="flex-1 min-w-0 truncate text-sm font-medium text-slate-800">{title}</p>
        <MoveControls noun={ITEM_NOUN[section]} index={index} count={count} onMove={(d) => onChange(moveItem(resume, section, index, d))} />
        <IconButton
          label={`Remove ${ITEM_NOUN[section]}`}
          icon={Trash2}
          className="hover:!text-red-600 hover:!bg-red-50"
          onClick={() => onChange(removeItem(resume, section, index))}
        />
      </div>
      <div className="grid gap-3 p-3 sm:grid-cols-2">
        {FIELDS[section].map((f) => {
          const common = {
            id: `${uid}-${f.key}`,
            label: f.label,
            value: item[f.key] ?? '',
            maxLength: f.max,
            placeholder: f.placeholder,
            onChange: (e) => set({ [f.key]: e.target.value }),
            containerClassName: f.wide ? 'sm:col-span-2' : '',
          };
          if (HAS_CURRENT.has(section) && f.key === 'end_date') {
            return (
              <div key={f.key}>
                <Input {...common} disabled={item.current} value={item.current ? 'Present' : common.value} />
                <label className="mt-1.5 inline-flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={Boolean(item.current)}
                    onChange={(e) => set({ current: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-brand-primary focus:ring-brand-primary"
                  />
                  {section === 'internships' ? 'Still ongoing' : 'I work here now'}
                </label>
              </div>
            );
          }
          return f.area ? <Textarea key={f.key} rows={2} {...common} /> : <Input key={f.key} {...common} />;
        })}
        {HAS_BULLETS.has(section) ? (
          <Bullets section={section} index={index} item={item} resume={resume} onChange={onChange} />
        ) : null}
      </div>
    </li>
  );
}

function ListSection({ section, resume, onChange }) {
  const items = resume[section] || [];
  return (
    <div className="space-y-3">
      {items.length ? (
        <ol className="space-y-3">
          {items.map((item, i) => (
            <ItemCard
              key={item.id || i}
              section={section}
              item={item}
              index={i}
              count={items.length}
              resume={resume}
              onChange={onChange}
            />
          ))}
        </ol>
      ) : null}
      {canAdd(resume, section) ? (
        <Button variant="outline" size="sm" leftIcon={Plus} onClick={() => onChange(addItem(resume, section))}>
          {ADD_LABEL[section]}
        </Button>
      ) : (
        <p className="text-xs text-brand-muted">You have reached the limit of {LIMITS[section]} for this section.</p>
      )}
    </div>
  );
}

function SkillsEditor({ resume, onChange }) {
  const [draft, setDraft] = useState('');
  const uid = useId();
  const skills = resume.skills || [];
  const commit = () => {
    if (!draft.trim()) return;
    onChange(addSkills(resume, draft));
    setDraft('');
  };
  return (
    <div>
      <div className="flex gap-2">
        <Input
          id={`${uid}-skill`}
          aria-label="Add a skill"
          value={draft}
          maxLength={LIMITS.skill * 10}
          placeholder="Python, React, SQL"
          disabled={skills.length >= LIMITS.skills}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            } else if (e.key === 'Backspace' && !draft && skills.length) {
              onChange(removeSkill(resume, skills.length - 1));
            }
          }}
        />
        <Button variant="outline" onClick={commit} disabled={!draft.trim()}>
          Add
        </Button>
      </div>
      {skills.length ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {skills.map((s, i) => (
            <li
              key={`${s}-${i}`}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 pl-3 pr-1 text-sm text-slate-800"
            >
              {s}
              <button
                type="button"
                aria-label={`Remove ${s}`}
                onClick={() => onChange(removeSkill(resume, i))}
                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-900"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-2 text-xs text-brand-muted">
        {skills.length} of {LIMITS.skills}
      </p>
    </div>
  );
}

export function ContactEditor({ resume, onChange }) {
  const uid = useId();
  const p = resume.personal_info;
  const fields = [
    { key: 'full_name', label: 'Full name', max: 120, autoComplete: 'name' },
    { key: 'headline', label: 'Headline', max: 160, placeholder: 'Final year CSE student, backend developer' },
    { key: 'email', label: 'Email', max: 254, type: 'email', autoComplete: 'email' },
    { key: 'phone', label: 'Phone', max: 40, type: 'tel', autoComplete: 'tel' },
    { key: 'location', label: 'City', max: 120, placeholder: 'Hyderabad' },
    { key: 'linkedin', label: 'LinkedIn', max: 300, placeholder: 'linkedin.com/in/you' },
    { key: 'github', label: 'GitHub', max: 300, placeholder: 'github.com/you' },
    { key: 'portfolio', label: 'Portfolio or website', max: 300 },
  ];
  return (
    <section aria-labelledby={`${uid}-h`} className="rounded-card border border-slate-200 bg-white p-4 sm:p-5">
      <h2 id={`${uid}-h`} className="text-base font-semibold text-slate-900">Contact details</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {fields.map((f) => (
          <Input
            key={f.key}
            id={`${uid}-${f.key}`}
            label={f.label}
            type={f.type || 'text'}
            autoComplete={f.autoComplete}
            value={p[f.key] ?? ''}
            maxLength={f.max}
            placeholder={f.placeholder}
            onChange={(e) => onChange({ ...resume, personal_info: { ...p, [f.key]: e.target.value } })}
          />
        ))}
      </div>
    </section>
  );
}

export function SectionEditor({ sectionKey, index, count, resume, onChange }) {
  const uid = useId();
  let body;
  if (sectionKey === 'summary') {
    body = (
      <Textarea
        id={`${uid}-summary`}
        aria-label="Summary"
        rows={4}
        value={resume.summary}
        maxLength={LIMITS.summary}
        onChange={(e) => onChange({ ...resume, summary: e.target.value })}
        helperText={`${resume.summary.length} of ${LIMITS.summary} characters`}
      />
    );
  } else if (sectionKey === 'skills') {
    body = <SkillsEditor resume={resume} onChange={onChange} />;
  } else {
    body = <ListSection section={sectionKey} resume={resume} onChange={onChange} />;
  }

  return (
    <section aria-labelledby={`${uid}-h`} className="rounded-card border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <h2 id={`${uid}-h`} className="text-base font-semibold text-slate-900">
            {SECTION_TITLES[sectionKey]}
          </h2>
          <p className="mt-0.5 text-xs text-brand-muted">{SECTION_HELP[sectionKey]}</p>
        </div>
        <MoveControls
          noun={`${SECTION_TITLES[sectionKey]} section`}
          index={index}
          count={count}
          onMove={(d) => onChange(moveSection(resume, sectionKey, d))}
        />
      </div>
      <div className="mt-3">{body}</div>
    </section>
  );
}
