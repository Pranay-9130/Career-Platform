import React, { useState, useId } from 'react';
import { Target, Calculator, Layers, CheckCircle2, AlertCircle } from 'lucide-react';
import { Card, Badge } from '@/components/common';
import { planCgpaTarget } from '@/utils/survivalKit';
import WeightedGradePanel from './WeightedGradePanel';

const TABS = [
  { id: 'sgpa', label: 'Semester SGPA', icon: Calculator },
  { id: 'cgpa', label: 'CGPA from semesters', icon: Layers },
  { id: 'cgpa_planner', label: 'Target CGPA planner', icon: Target },
];

export default function CgpaCalculator() {
  const [activeTab, setActiveTab] = useState('sgpa');
  const currentCgpaInputId = useId();
  const completedSemsInputId = useId();
  const targetCgpaInputId = useId();
  const totalSemsInputId = useId();

  // Mode 2: CGPA & Target Planner State
  const [currentCgpa, setCurrentCgpa] = useState(7.8);
  const [completedSems, setCompletedSems] = useState(4);
  const [targetCgpa, setTargetCgpa] = useState(8.5);
  const [totalSems, setTotalSems] = useState(8);
  const [formulaMode, setFormulaMode] = useState('standard'); // 'standard' (-0.75)*10 | 'cbse' (*9.5) | 'direct' (*10)

  // Percentage equivalents
  const getPercentage = (gpa) => {
    if (formulaMode === 'standard') return Math.max(0, (gpa - 0.75) * 10).toFixed(1);
    if (formulaMode === 'cbse') return Math.max(0, gpa * 9.5).toFixed(1);
    return Math.max(0, gpa * 10).toFixed(1);
  };

  // Target Planner Calculations
  const {
    target: tgtGpa,
    remainingSems,
    requiredSgpa,
    alreadySecured,
    isAchievable: isTargetAchievable,
    maxAchievableCgpa,
  } = planCgpaTarget({ currentCgpa, completedSems, totalSems, targetCgpa });

  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Grade calculators" className="flex flex-wrap border-b border-slate-200">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-2 ${
              activeTab === tab.id
                ? 'border-brand-primary text-brand-primary'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <tab.icon className="w-4 h-4" />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'sgpa' && <WeightedGradePanel key="sgpa" mode="sgpa" />}
      {activeTab === 'cgpa' && <WeightedGradePanel key="cgpa" mode="cgpa" />}
      {activeTab === 'cgpa_planner' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 space-y-4">
            <Card className="p-6 border-slate-200 shadow-card bg-white space-y-5">
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Academic Standing & Target</h4>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor={currentCgpaInputId} className="text-xs font-semibold text-slate-700">Current CGPA</label>
                  <input
                    id={currentCgpaInputId}
                    type="number"
                    step="0.01"
                    min="0"
                    max="10"
                    value={currentCgpa}
                    onChange={(e) => setCurrentCgpa(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary outline-hidden"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={completedSemsInputId} className="text-xs font-semibold text-slate-700">Completed Semesters</label>
                  <input
                    id={completedSemsInputId}
                    type="number"
                    min="1"
                    max="7"
                    value={completedSems}
                    onChange={(e) => setCompletedSems(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor={targetCgpaInputId} className="text-xs font-semibold text-slate-700">Target Graduation CGPA</label>
                  <input
                    id={targetCgpaInputId}
                    type="number"
                    step="0.01"
                    min="0"
                    max="10"
                    value={targetCgpa}
                    onChange={(e) => setTargetCgpa(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary outline-hidden"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={totalSemsInputId} className="text-xs font-semibold text-slate-700">Total Program Semesters</label>
                  <input
                    id={totalSemsInputId}
                    type="number"
                    min="2"
                    max="10"
                    value={totalSems}
                    onChange={(e) => setTotalSems(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary outline-hidden"
                  />
                </div>
              </div>

              {/* Formula Mode Toggle */}
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <label className="text-xs font-semibold text-slate-700">Percentage Formula</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormulaMode('standard')}
                    className={`p-2 text-[11px] font-bold rounded-xl border transition-colors ${
                      formulaMode === 'standard'
                        ? 'bg-brand-veryLight border-brand-primary text-brand-primary'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    (CGPA - 0.75) × 10
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormulaMode('cbse')}
                    className={`p-2 text-[11px] font-bold rounded-xl border transition-colors ${
                      formulaMode === 'cbse'
                        ? 'bg-brand-veryLight border-brand-primary text-brand-primary'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    CGPA × 9.5
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormulaMode('direct')}
                    className={`p-2 text-[11px] font-bold rounded-xl border transition-colors ${
                      formulaMode === 'direct'
                        ? 'bg-brand-veryLight border-brand-primary text-brand-primary'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    CGPA × 10
                  </button>
                </div>
              </div>
            </Card>
          </div>

          {/* Target Planning Result */}
          <div className="lg:col-span-6 space-y-4">
            <Card
              className={`p-6 border ${
                isTargetAchievable ? 'border-emerald-200 bg-emerald-50/40' : 'border-red-200 bg-red-50/40'
              } shadow-card space-y-5`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Required Performance</span>
                <Badge variant={isTargetAchievable ? 'success' : 'danger'} size="sm">
                  {isTargetAchievable ? 'Mathematically Achievable' : 'Beyond 10.0 Maximum'}
                </Badge>
              </div>

              <div>
                <span
                  className={`text-4xl sm:text-5xl font-extrabold font-display ${
                    isTargetAchievable ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {isTargetAchievable ? requiredSgpa.toFixed(2) : '> 10.0'}
                </span>
                <span className="text-xs font-medium text-slate-600 block mt-1">
                  Required average SGPA across the remaining <strong>{remainingSems}</strong> semesters
                </span>
                <span className="text-xs font-medium text-slate-500 block mt-1">
                  A {tgtGpa} CGPA is about {getPercentage(tgtGpa)}% marks with the selected formula.
                </span>
              </div>

              <div className="p-4 rounded-xl bg-white border border-slate-200/90 text-xs space-y-2">
                {isTargetAchievable ? (
                  <div className="flex items-start gap-2.5 text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
                    <span>
                      {alreadySecured ? (
                        <>Your current CGPA already keeps you at or above <strong>{tgtGpa} CGPA</strong>, whatever you score in the remaining {remainingSems} semesters.</>
                      ) : (
                        <>
                          To achieve your target of <strong>{tgtGpa} CGPA</strong>, you must score an average of at least{' '}
                          <strong>{requiredSgpa.toFixed(2)} SGPA</strong> in each of your upcoming {remainingSems} semesters.
                        </>
                      )}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 text-red-800">
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                    <span>
                      Reaching {tgtGpa} CGPA is mathematically not possible within the remaining {remainingSems} semesters, as it exceeds the 10.0 cap. Maximum achievable CGPA is{' '}
                      <strong>{maxAchievableCgpa.toFixed(2)}</strong>.
                    </span>
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
