import {
  Compass,
  Target,
  FolderGit2,
  FileCheck2,
  Briefcase,
  BookOpen,
  FileText,
  Calculator,
} from 'lucide-react';

/** Icons for journey steps and tools, keyed by the ids in constants/journey.js. */
export const STEP_ICONS = {
  discover: Compass,
  learn: Target,
  build: FolderGit2,
  prepare: FileCheck2,
  apply: Briefcase,
};

export const TOOL_ICONS = {
  'career-quiz': Compass,
  'skill-check': Target,
  projects: FolderGit2,
  'ats-check': FileCheck2,
  'placement-prep': BookOpen,
  templates: FileText,
  jobs: Briefcase,
  'college-tools': Calculator,
};
