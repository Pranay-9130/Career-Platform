import React, { useId, useMemo, useState } from 'react';
import { Plus, Trash2, RotateCcw, Calculator, AlertCircle } from 'lucide-react';
import { Button, Card, Badge } from '@/components/common';
import { calculateCgpa, calculateSgpa } from '@/utils/survivalKit';
import usePlatformSettings from '@/hooks/usePlatformSettings';
import { gradingScales } from '@/utils/platformSettings';

// Grade points on the common 10-point scale, offered as suggestions; any decimal is allowed.
const TEN_POINT_GRADES = [
  { grade: 'O', point: 10 },
  { grade: 'A+', point: 9 },
  { grade: 'A', point: 8 },
  { grade: 'B+', point: 7 },
  { grade: 'B', point: 6 },
  { grade: 'C', point: 5 },
  { grade: 'P', point: 4 },
  { grade: 'F', point: 0 },
];

const MODES = {
  sgpa: {
    title: 'Courses this semester',
    rowNoun: 'course',
    namePlaceholder: 'Subject or lab name',
    valueKey: 'gradePoint',
    valueLabel: 'Grade points',
    resultLabel: 'Semester SGPA',
    pointsLabel: 'Weighted grade points',
    help: 'SGPA = sum of (credits x grade points) / total credits.',
    blankRow: () => ({ name: '', credits: '', gradePoint: '' }),
    calculate: (rows, scaleMax) => {
      const r = calculateSgpa(rows, { scaleMax });
      return { ...r, result: r.sgpa };
    },
  },
  cgpa: {
    title: 'Completed semesters',
    rowNoun: 'semester',
    namePlaceholder: 'Semester name',
    valueKey: 'sgpa',
    valueLabel: 'SGPA',
    resultLabel: 'CGPA',
    pointsLabel: 'Weighted SGPA points',
    help: 'CGPA = credit-weighted average of your semester SGPAs.',
    blankRow: () => ({ name: '', credits: '', sgpa: '' }),
    calculate: (rows, scaleMax) => {
      const r = calculateCgpa(rows, { scaleMax });
      return { ...r, result: r.cgpa };
    },
  },
};

function formatNumber(value) {
  return Number.isFinite(value) ? String(Math.round(value * 100) / 100) : '0';
}

const inputClass = (hasError) =>
  `w-full px-3 py-1.5 rounded-lg border text-xs font-medium outline-hidden bg-white focus:ring-1 ${
    hasError ? 'border-rose-400 focus:ring-rose-400' : 'border-slate-200 focus:ring-brand-primary'
  }`;

export default function WeightedGradePanel({ mode = 'sgpa' }) {
  const config = MODES[mode];
  const baseId = useId();
  const gradeListId = `${baseId}-grades`;
  const scales = gradingScales(usePlatformSettings());
  const [chosenScale, setChosenScale] = useState(null);
  // Until the student picks one, follow the admin's first scale (settings may load after mount).
  const scaleMax = scales.includes(chosenScale) ? chosenScale : scales[0];
  const [rows, setRows] = useState(() => [config.blankRow(), config.blankRow(), config.blankRow()]);
  const [showErrors, setShowErrors] = useState(false);

  const outcome = useMemo(() => config.calculate(rows, scaleMax), [config, rows, scaleMax]);
  const errorFor = (index, field) => outcome.errors.find((e) => e.index === index && e.field === field);
  const totalError = outcome.errors.find((e) => e.field === 'total');

  const updateRow = (index, field, value) => {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  };
  const addRow = () => setRows((current) => [...current, config.blankRow()]);
  const removeRow = (index) => setRows((current) => current.filter((_, i) => i !== index));
  const reset = () => {
    setRows([config.blankRow(), config.blankRow(), config.blankRow()]);
    setShowErrors(false);
  };

  const hasResult = outcome.result !== null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-8 space-y-4">
        <Card className="p-6 border-slate-200 shadow-card bg-white space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">{config.title}</h4>
            <div className="flex items-center gap-2">
              <label htmlFor={`${baseId}-scale`} className="sr-only">
                Grading scale
              </label>
              <select
                id={`${baseId}-scale`}
                value={scaleMax}
                onChange={(e) => setChosenScale(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium bg-white"
              >
                {scales.map((value) => (
                  <option key={value} value={value}>
                    {value}-point scale
                  </option>
                ))}
              </select>
              <Button variant="outline" size="sm" onClick={addRow} leftIcon={Plus}>
                Add {config.rowNoun}
              </Button>
            </div>
          </div>

          {scaleMax === 10 && mode === 'sgpa' && (
            <datalist id={gradeListId}>
              {TEN_POINT_GRADES.map((g) => (
                <option key={g.grade} value={g.point} label={`${g.grade} (${g.point})`} />
              ))}
            </datalist>
          )}

          <div className="space-y-3">
            {rows.map((row, index) => {
              const creditsError = showErrors && errorFor(index, 'credits');
              const valueError = showErrors && errorFor(index, config.valueKey);
              const nameId = `${baseId}-name-${index}`;
              const creditsId = `${baseId}-credits-${index}`;
              const valueId = `${baseId}-value-${index}`;
              return (
                <div
                  key={index}
                  className="p-3 bg-slate-50/70 border border-slate-200/80 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-3 items-start"
                >
                  <div className="sm:col-span-6">
                    <label htmlFor={nameId} className="text-[10px] font-semibold text-slate-500 block mb-1">
                      {config.rowNoun === 'course' ? 'Course' : 'Semester'} {index + 1}
                    </label>
                    <input
                      id={nameId}
                      type="text"
                      value={row.name}
                      onChange={(e) => updateRow(index, 'name', e.target.value)}
                      placeholder={config.namePlaceholder}
                      className={inputClass(false)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor={creditsId} className="text-[10px] font-semibold text-slate-500 block mb-1">
                      Credits
                    </label>
                    <input
                      id={creditsId}
                      type="text"
                      inputMode="decimal"
                      value={row.credits}
                      onChange={(e) => updateRow(index, 'credits', e.target.value)}
                      placeholder="e.g. 3.5"
                      aria-invalid={Boolean(creditsError)}
                      aria-describedby={creditsError ? `${creditsId}-error` : undefined}
                      className={inputClass(creditsError)}
                    />
                    {creditsError && (
                      <p id={`${creditsId}-error`} className="mt-1 text-[10px] text-rose-600">
                        {creditsError.message}
                      </p>
                    )}
                  </div>
                  <div className="sm:col-span-3">
                    <label htmlFor={valueId} className="text-[10px] font-semibold text-slate-500 block mb-1">
                      {config.valueLabel}
                    </label>
                    <input
                      id={valueId}
                      type="text"
                      inputMode="decimal"
                      list={scaleMax === 10 && mode === 'sgpa' ? gradeListId : undefined}
                      value={row[config.valueKey]}
                      onChange={(e) => updateRow(index, config.valueKey, e.target.value)}
                      placeholder={`0 to ${scaleMax}`}
                      aria-invalid={Boolean(valueError)}
                      aria-describedby={valueError ? `${valueId}-error` : undefined}
                      className={inputClass(valueError)}
                    />
                    {valueError && (
                      <p id={`${valueId}-error`} className="mt-1 text-[10px] text-rose-600">
                        {valueError.message}
                      </p>
                    )}
                  </div>
                  <div className="sm:col-span-1 flex justify-end sm:pt-5">
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(index)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                        aria-label={`Remove ${config.rowNoun} ${index + 1}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <p className="text-[11px] text-slate-500">{config.help}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={reset} leftIcon={RotateCcw}>
                Reset
              </Button>
              <Button variant="primary" size="sm" onClick={() => setShowErrors(true)} leftIcon={Calculator}>
                Calculate
              </Button>
            </div>
          </div>
        </Card>
      </div>

      <div className="lg:col-span-4 space-y-4">
        <Card className="p-6 border-blue-200 shadow-card bg-blue-50/70 space-y-5" aria-live="polite">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{config.resultLabel}</span>
            <Badge variant="primary" size="sm">
              {scaleMax}-point scale
            </Badge>
          </div>

          {showErrors && !hasResult ? (
            <div className="flex items-start gap-2 text-xs text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{totalError ? totalError.message : 'Fix the highlighted fields to see your result.'}</span>
            </div>
          ) : (
            <div>
              <span className="text-5xl font-extrabold font-display text-brand-primary">
                {hasResult ? outcome.result.toFixed(2) : '0.00'}
              </span>
              {!hasResult && (
                <span className="text-xs font-medium text-slate-500 block mt-1">
                  Enter credits and {config.valueLabel.toLowerCase()}, then press Calculate.
                </span>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-slate-200/80 space-y-2 text-xs">
            <div className="flex justify-between py-1">
              <span className="text-slate-600">Total credits</span>
              <span className="font-bold text-slate-900">{formatNumber(outcome.totalCredits)}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-600">{config.pointsLabel}</span>
              <span className="font-bold text-slate-900">{formatNumber(outcome.weightedPoints)}</span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
