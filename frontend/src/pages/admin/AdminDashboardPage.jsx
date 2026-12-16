import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import {
  ShieldCheck,
  Clock,
  Users,
  AlertCircle,
  CheckCircle2,
  XCircle,
  MessageSquare,
  ExternalLink,
  Eye,
  RefreshCw,
  Search,
  Filter,
  FileText,
  Github,
  Globe,
  Download,
  Layers,
  ChevronRight,
  Briefcase,
  Plus,
  Edit,
  Trash2,
  ToggleLeft,
  ToggleRight,
  Mail,
  GraduationCap,
  Star,
  Palette,
  Check,
  X,
  Building,
  MapPin,
  DollarSign,
  Send,
  Upload,
  Lightbulb,
  Workflow,
  LayoutDashboard,
} from 'lucide-react';
import adminService from '../../services/adminService';
import { jobApplicantService } from '../../services/jobApplicantService';
import { Button, Badge, Modal, Input, Alert } from '@/components/common';
import { apiError } from '@/utils/institutions';
import AccountBreakdown from '@/components/admin/AccountBreakdown';
import {
  formatSalary,
  formatDeadline,
  formatStartDate,
  formatApplicationWindow,
  isValidSafeHttpsUrl,
  isValidGoogleFormUrl,
  isValidEmail,
  APPLICATION_METHODS,
  ELIGIBLE_BATCH_OPTIONS,
  CANDIDATE_TYPE_OPTIONS,
  ELIGIBLE_QUALIFICATION_OPTIONS,
  EXPERIENCE_REQUIREMENT_OPTIONS,
  formatCustomExperience,
  parseExperienceRequirements,
} from '@/utils/jobHelpers';

export default function AdminDashboardPage() {
  const location = useLocation();
  const navigate = useNavigate();

  // Active Tab: overview | projects | jobs | students | templates
  const getTabFromPath = () => {
    if (location.pathname.includes('/admin/projects')) return 'projects';
    if (location.pathname.includes('/admin/jobs')) return 'jobs';
    if (location.pathname.includes('/admin/students')) return 'students';
    if (location.pathname.includes('/admin/templates')) return 'templates';
    return 'overview';
  };

  const [activeTab, setActiveTab] = useState(getTabFromPath());

  useEffect(() => {
    setActiveTab(getTabFromPath());
  }, [location.pathname]);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    if (tabId === 'overview') navigate('/admin/dashboard');
    else navigate(`/admin/${tabId}`);
  };

  // Global KPI Stats
  const [stats, setStats] = useState({
    pending_submissions: 0,
    published_projects: 0,
    total_students: 0,
    total_jobs: 0,
    flagged_reports: 0,
  });
  const [loadingStats, setLoadingStats] = useState(true);

  // 1. Projects Queue State
  const [queue, setQueue] = useState([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [projectStatusFilter, setProjectStatusFilter] = useState('Submitted');
  const [projectSearchQuery, setProjectSearchQuery] = useState('');
  const [selectedProject, setSelectedProject] = useState(null);
  const [reviewerNotes, setReviewerNotes] = useState('');
  const [moderating, setModerating] = useState(false);
  const [moderationFeedback, setModerationFeedback] = useState(null);
  // One banner for list loads and quick actions that have no form of their own.
  const [pageError, setPageError] = useState('');
  const showError = useCallback((err, fallback) => setPageError(apiError(err, fallback)), []);

  // 2. Jobs Management State
  const [jobsList, setJobsList] = useState([]);
  const [applicantCounts, setApplicantCounts] = useState({});
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [jobSearchQuery, setJobSearchQuery] = useState('');
  const [jobSearchInput, setJobSearchInput] = useState('');
  const [jobStatusFilter, setJobStatusFilter] = useState('all');
  const [isJobModalOpen, setIsJobModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState(null);
  const [jobFormSubmitting, setJobFormSubmitting] = useState(false);
  const [jobActionFeedback, setJobActionFeedback] = useState(null);

  const initialJobFormData = {
    title: '',
    company_name: '',
    company_logo_url: '',
    company_website: '',
    domain: 'Software Engineering',
    job_type: 'Full-time',
    work_mode: 'Remote',
    location: 'Remote',
    has_salary: false,
    stipend_or_salary: '',
    experience_level: 'Entry Level',
    skills_required: '',
    description: '',
    responsibilities: '',
    requirements: '',
    apply_url: '',
    application_method: 'INTERNAL',
    application_url: '',
    recruiter_email: '',
    application_instructions: '',
    is_active: true,
    is_featured: false,
    immediate_start: true,
    application_start_date: '',
    no_deadline: true,
    deadline: '',
    eligible_batches: [],
    candidate_type: '',
    eligible_qualifications: [],
    experience_requirements: '',
    is_custom_experience: false,
    custom_min_experience: '',
    custom_max_experience: '',
  };
  const [jobFormData, setJobFormData] = useState(initialJobFormData);

  // 3. Students Directory State
  const [studentsList, setStudentsList] = useState([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [studentSearchInput, setStudentSearchInput] = useState('');

  // 4. Resume Templates State
  const [templatesList, setTemplatesList] = useState([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [templateFormSubmitting, setTemplateFormSubmitting] = useState(false);
  const [templateActionFeedback, setTemplateActionFeedback] = useState(null);
  const [templateSearchQuery, setTemplateSearchQuery] = useState('');
  const [templateStatusFilter, setTemplateStatusFilter] = useState('ALL');

  const initialTemplateFormData = {
    id: '',
    name: '',
    badge: 'Professional',
    description: '',
    tagline: '',
    preview_image_url: '',
    download_url: '',
    uploaded_file_name: '',
    ats_score: '98/100',
    best_for: 'Software Engineers, Freshers, All Domains',
    preview_accent: '#F97316',
    is_active: true,
  };
  const [templateFormData, setTemplateFormData] = useState(initialTemplateFormData);
  const [templateFileUploading, setTemplateFileUploading] = useState(false);

  // =========================================================================
  // API LOADERS
  // =========================================================================

  const fetchStats = useCallback(async () => {
    try {
      setLoadingStats(true);
      const data = await adminService.getAdminStats();
      setStats(data);
    } catch (err) {
      showError(err, 'Could not load the admin numbers.');
    } finally {
      setLoadingStats(false);
    }
  }, [showError]);

  const fetchQueue = useCallback(async () => {
    try {
      setLoadingQueue(true);
      const data = await adminService.getModerationQueue(projectStatusFilter);
      setQueue(data || []);
    } catch (err) {
      showError(err, 'Could not load the moderation queue.');
    } finally {
      setLoadingQueue(false);
    }
  }, [projectStatusFilter, showError]);

  // Debounce search inputs by 350 ms to prevent API floods on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => setJobSearchQuery(jobSearchInput), 350);
    return () => clearTimeout(timer);
  }, [jobSearchInput]);

  useEffect(() => {
    const timer = setTimeout(() => setStudentSearchQuery(studentSearchInput), 350);
    return () => clearTimeout(timer);
  }, [studentSearchInput]);

  const fetchJobs = useCallback(async () => {
    try {
      setLoadingJobs(true);
      const [data, counts] = await Promise.all([
        adminService.getJobs({
          search: jobSearchQuery,
          status: jobStatusFilter,
        }),
        jobApplicantService.counts().catch(() => ({})),
      ]);
      setJobsList(data || []);
      setApplicantCounts(counts);
    } catch (err) {
      showError(err, 'Could not load jobs.');
    } finally {
      setLoadingJobs(false);
    }
  }, [jobSearchQuery, jobStatusFilter, showError]);

  const fetchStudents = useCallback(async () => {
    try {
      setLoadingStudents(true);
      const data = await adminService.getStudents({
        search: studentSearchQuery,
      });
      setStudentsList(data || []);
    } catch (err) {
      showError(err, 'Could not load students.');
    } finally {
      setLoadingStudents(false);
    }
  }, [studentSearchQuery, showError]);

  const fetchTemplates = useCallback(async () => {
    try {
      setLoadingTemplates(true);
      const data = await adminService.getTemplates();
      setTemplatesList(data || []);
    } catch (err) {
      showError(err, 'Could not load templates.');
    } finally {
      setLoadingTemplates(false);
    }
  }, [showError]);

  const lastActiveTabRef = useRef(null);
  const lastLoadedSubTabRef = useRef(null);

  useEffect(() => {
    if (activeTab === 'overview') {
      if (lastActiveTabRef.current !== 'overview') {
        Promise.all([fetchStats(), fetchQueue()]);
      }
    } else {
      if (lastActiveTabRef.current !== activeTab) {
        fetchStats();
      }
    }
    lastActiveTabRef.current = activeTab;
  }, [activeTab, fetchStats, fetchQueue]);

  const lastFetchKeyRef = useRef({});

  useEffect(() => {
    if (activeTab === 'projects') {
      const key = `projects:${projectStatusFilter}`;
      if (lastFetchKeyRef.current.projects !== key) {
        lastFetchKeyRef.current.projects = key;
        fetchQueue();
      }
    } else if (activeTab === 'jobs') {
      const key = `jobs:${jobStatusFilter}:${jobSearchQuery}`;
      if (lastFetchKeyRef.current.jobs !== key) {
        lastFetchKeyRef.current.jobs = key;
        fetchJobs();
      }
    } else if (activeTab === 'students') {
      const key = `students:${studentSearchQuery}`;
      if (lastFetchKeyRef.current.students !== key) {
        lastFetchKeyRef.current.students = key;
        fetchStudents();
      }
    } else if (activeTab === 'templates') {
      if (!lastFetchKeyRef.current.templates) {
        lastFetchKeyRef.current.templates = true;
        fetchTemplates();
      }
    }
  }, [activeTab, projectStatusFilter, jobStatusFilter, jobSearchQuery, studentSearchQuery, fetchQueue, fetchJobs, fetchStudents, fetchTemplates]);

  // =========================================================================
  // MODERATION ACTIONS (With automated student email notification)
  // =========================================================================

  const handleOpenReview = (project) => {
    setSelectedProject(project);
    setReviewerNotes(project.reviewer_notes || '');
    setModerationFeedback(null);
  };

  const handleModerate = async (action) => {
    if (!selectedProject) return;

    if ((action === 'reject' || action === 'request_changes') && !reviewerNotes.trim()) {
      setModerationFeedback({
        type: 'error',
        text: 'Please provide feedback comments so the student knows why their submission was rejected or what changes are needed.',
      });
      return;
    }

    try {
      setModerating(true);
      const updated = await adminService.moderateProject(selectedProject.id, {
        action,
        reviewer_notes: reviewerNotes.trim() || undefined,
      });

      const actionText =
        action === 'approve'
          ? 'approved & published to the showcase'
          : action === 'reject'
          ? 'rejected (feedback comments emailed to student)'
          : 'returned for revisions (instructions emailed to student)';

      setModerationFeedback({
        type: action === 'approve' ? 'success' : action === 'reject' ? 'error' : 'warning',
        text: `Project '${updated.title}' has been ${actionText}! Email notification dispatched.`,
      });

      // Update queue locally
      setQueue((prev) =>
        projectStatusFilter === 'All'
          ? prev.map((p) => (p.id === updated.id ? updated : p))
          : prev.filter((p) => p.id !== updated.id)
      );

      fetchStats();

      setTimeout(() => {
        setSelectedProject(null);
        setModerationFeedback(null);
      }, 1500);
    } catch (err) {
      console.error('Moderation action failed:', err);
      setModerationFeedback({
        type: 'error',
        text: err?.response?.data?.detail || 'Failed to apply moderation action. Please try again.',
      });
    } finally {
      setModerating(false);
    }
  };

  // =========================================================================
  // JOBS ACTIONS (Add, Edit, Toggle Publish, Delete)
  // =========================================================================

  const handleOpenCreateJob = () => {
    setEditingJob(null);
    setJobFormData(initialJobFormData);
    setJobActionFeedback(null);
    setIsJobModalOpen(true);
  };

  const handleOpenEditJob = (job) => {
    setEditingJob(job);
    const hasSalary = Boolean(
      job.stipend_or_salary &&
      job.stipend_or_salary.trim() &&
      job.stipend_or_salary.toLowerCase() !== 'competitive' &&
      job.stipend_or_salary.toLowerCase() !== 'not disclosed'
    );
    const hasDeadline = Boolean(job.deadline);
    const hasStartDate = Boolean(job.application_start_date);

    const resolvedMethod = job.application_method || 'INTERNAL';
    let defaultUrl = job.application_url || '';
    let defaultEmail = job.recruiter_email || '';
    if (!defaultUrl && job.apply_url && (resolvedMethod === 'GOOGLE_FORM' || resolvedMethod === 'EXTERNAL_URL')) {
      defaultUrl = job.apply_url;
    }
    if (!defaultEmail && job.apply_url && resolvedMethod === 'EMAIL') {
      defaultEmail = job.apply_url.replace(/^mailto:/i, '');
    }

    setJobFormData({
      title: job.title || '',
      company_name: job.company_name || '',
      company_logo_url: job.company_logo_url || '',
      company_website: job.company_website || '',
      domain: job.domain || 'Software Engineering',
      job_type: job.job_type || 'Full-time',
      work_mode: job.work_mode || 'Remote',
      location: job.location || '',
      has_salary: hasSalary,
      stipend_or_salary: hasSalary ? job.stipend_or_salary : '',
      experience_level: job.experience_level || 'Entry Level',
      skills_required: Array.isArray(job.skills_required) ? job.skills_required.join(', ') : job.skills_required || '',
      description: job.description || '',
      responsibilities: Array.isArray(job.responsibilities) ? job.responsibilities.join('\n') : job.responsibilities || '',
      requirements: Array.isArray(job.requirements) ? job.requirements.join('\n') : job.requirements || '',
      apply_url: job.apply_url || '',
      application_method: resolvedMethod,
      application_url: defaultUrl,
      recruiter_email: defaultEmail,
      application_instructions: job.application_instructions || '',
      is_active: job.is_active ?? true,
      is_featured: job.is_featured ?? false,
      immediate_start: !hasStartDate,
      application_start_date: hasStartDate ? job.application_start_date.split('T')[0] : '',
      no_deadline: !hasDeadline,
      deadline: hasDeadline ? job.deadline.split('T')[0] : '',
      eligible_batches: Array.isArray(job.eligible_batches) ? job.eligible_batches : [],
      candidate_type: job.candidate_type || '',
      eligible_qualifications: Array.isArray(job.eligible_qualifications) ? job.eligible_qualifications : [],
      experience_requirements: job.experience_requirements || '',
      is_custom_experience: Boolean(job.experience_requirements && !EXPERIENCE_REQUIREMENT_OPTIONS.includes(job.experience_requirements)),
      custom_min_experience: parseExperienceRequirements(job.experience_requirements).min || '',
      custom_max_experience: parseExperienceRequirements(job.experience_requirements).max || '',
    });
    setJobActionFeedback(null);
    setIsJobModalOpen(true);
  };

  const handleSaveJob = async (e) => {
    e.preventDefault();
    if (!jobFormData.title.trim() || !jobFormData.company_name.trim() || !jobFormData.description.trim()) {
      setJobActionFeedback({ type: 'error', text: 'Job title, company name, and description are required.' });
      return;
    }

    // Validation for application methods
    if (jobFormData.application_method === 'GOOGLE_FORM') {
      if (!jobFormData.application_url?.trim()) {
        setJobActionFeedback({ type: 'error', text: 'Google Form URL is required for the External Google Form method.' });
        return;
      }
      if (!isValidGoogleFormUrl(jobFormData.application_url)) {
        setJobActionFeedback({
          type: 'error',
          text: 'Please enter a valid Google Form URL (e.g. https://forms.gle/... or https://docs.google.com/forms/d/e/.../viewform).',
        });
        return;
      }
    } else if (jobFormData.application_method === 'EXTERNAL_URL') {
      if (!jobFormData.application_url?.trim()) {
        setJobActionFeedback({ type: 'error', text: 'Application URL is required for the External Application Website method.' });
        return;
      }
      if (!isValidSafeHttpsUrl(jobFormData.application_url)) {
        setJobActionFeedback({
          type: 'error',
          text: 'Application URL must start with a secure "https://" address.',
        });
        return;
      }
    } else if (jobFormData.application_method === 'EMAIL') {
      if (!jobFormData.recruiter_email?.trim()) {
        setJobActionFeedback({ type: 'error', text: 'Recruiter email is required for the Recruiter Email method.' });
        return;
      }
      if (!isValidEmail(jobFormData.recruiter_email)) {
        setJobActionFeedback({
          type: 'error',
          text: 'Please enter a valid recruiter email address (e.g. careers@company.com).',
        });
        return;
      }
    }

    // Validation for application start date vs deadline
    if (!jobFormData.immediate_start && jobFormData.application_start_date && !jobFormData.no_deadline && jobFormData.deadline) {
      if (new Date(jobFormData.deadline) < new Date(jobFormData.application_start_date)) {
        setJobActionFeedback({
          type: 'error',
          text: 'Application deadline cannot be earlier than the application start date.',
        });
        return;
      }
    }

    let calculatedApplyUrl = jobFormData.apply_url || '';
    if (jobFormData.application_method === 'GOOGLE_FORM' || jobFormData.application_method === 'EXTERNAL_URL') {
      calculatedApplyUrl = (jobFormData.application_url || '').trim();
    } else if (jobFormData.application_method === 'EMAIL') {
      calculatedApplyUrl = `mailto:${(jobFormData.recruiter_email || '').trim().toLowerCase()}`;
    } else if (jobFormData.application_method === 'INTERNAL') {
      calculatedApplyUrl = '';
    }

    const finalSalary = jobFormData.has_salary ? (jobFormData.stipend_or_salary || '').trim() : '';
    const finalStartDate = (!jobFormData.immediate_start && jobFormData.application_start_date)
      ? new Date(jobFormData.application_start_date).toISOString()
      : null;
    const finalDeadline = (!jobFormData.no_deadline && jobFormData.deadline)
      ? new Date(jobFormData.deadline).toISOString()
      : null;

    // Validation for custom experience requirements
    let finalExperience = null;
    if (jobFormData.is_custom_experience) {
      const minStr = String(jobFormData.custom_min_experience ?? '').trim();
      const maxStr = String(jobFormData.custom_max_experience ?? '').trim();

      if (minStr === '') {
        setJobActionFeedback({
          type: 'error',
          text: 'Please enter a valid Minimum Experience (Years) for the custom range.',
        });
        return;
      }

      const minNum = Number(minStr);
      if (isNaN(minNum) || minNum < 0) {
        setJobActionFeedback({
          type: 'error',
          text: 'Minimum Experience must be a non-negative number.',
        });
        return;
      }

      if (maxStr !== '') {
        const maxNum = Number(maxStr);
        if (isNaN(maxNum) || maxNum < minNum) {
          setJobActionFeedback({
            type: 'error',
            text: 'Maximum Experience cannot be less than Minimum Experience.',
          });
          return;
        }
      }

      finalExperience = formatCustomExperience(minStr, maxStr);
    } else if (jobFormData.experience_requirements && jobFormData.experience_requirements !== 'Not Specified') {
      finalExperience = jobFormData.experience_requirements.trim();
    }

    const { has_salary, immediate_start, no_deadline, is_custom_experience, custom_min_experience, custom_max_experience, ...cleanedData } = jobFormData;
    const payload = {
      ...cleanedData,
      apply_url: calculatedApplyUrl,
      application_url: jobFormData.application_url ? jobFormData.application_url.trim() : null,
      recruiter_email: jobFormData.recruiter_email ? jobFormData.recruiter_email.trim().toLowerCase() : null,
      application_instructions: jobFormData.application_instructions ? jobFormData.application_instructions.trim() : null,
      stipend_or_salary: finalSalary,
      application_start_date: finalStartDate,
      deadline: finalDeadline,
      eligible_batches: Array.isArray(jobFormData.eligible_batches) ? jobFormData.eligible_batches : [],
      candidate_type: jobFormData.candidate_type || null,
      eligible_qualifications: Array.isArray(jobFormData.eligible_qualifications) ? jobFormData.eligible_qualifications : [],
      experience_requirements: finalExperience || null,
      skills_required: jobFormData.skills_required
        ? jobFormData.skills_required.split(',').map((s) => s.trim()).filter(Boolean)
        : [],
      responsibilities: jobFormData.responsibilities
        ? jobFormData.responsibilities.split('\n').map((s) => s.trim()).filter(Boolean)
        : [],
      requirements: jobFormData.requirements
        ? jobFormData.requirements.split('\n').map((s) => s.trim()).filter(Boolean)
        : [],
    };

    try {
      setJobFormSubmitting(true);
      if (editingJob) {
        await adminService.updateJob(editingJob.id, payload);
        setJobActionFeedback({ type: 'success', text: 'Job posting updated successfully!' });
      } else {
        await adminService.createJob(payload);
        setJobActionFeedback({ type: 'success', text: 'New job posting created successfully!' });
      }

      fetchJobs();
      fetchStats();
      setTimeout(() => {
        setIsJobModalOpen(false);
        setJobActionFeedback(null);
      }, 1000);
    } catch (err) {
      console.error('Job save failed:', err);
      setJobActionFeedback({
        type: 'error',
        text: err?.response?.data?.detail || 'Failed to save job posting.',
      });
    } finally {
      setJobFormSubmitting(false);
    }
  };

  const handleToggleJobStatus = async (jobId) => {
    try {
      const updated = await adminService.toggleJobStatus(jobId);
      setJobsList((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
      fetchStats();
    } catch (err) {
      showError(err, 'Could not change the job status.');
    }
  };

  const handleDeleteJob = async (jobId, title) => {
    if (!window.confirm(`Are you sure you want to permanently delete '${title}'?`)) return;
    try {
      await adminService.deleteJob(jobId);
      setJobsList((prev) => prev.filter((j) => j.id !== jobId));
      fetchStats();
    } catch (err) {
      showError(err, 'Could not delete the job.');
    }
  };

  // =========================================================================
  // RESUME TEMPLATES ACTIONS
  // =========================================================================

  const handleOpenCreateTemplate = () => {
    setEditingTemplate(null);
    setTemplateFormData(initialTemplateFormData);
    setTemplateActionFeedback(null);
    setIsTemplateModalOpen(true);
  };

  const handleOpenEditTemplate = (tpl) => {
    setEditingTemplate(tpl);
    const existingFileName = tpl.download_url
      ? tpl.download_url.split('/').pop().replace(/^[a-f0-9]+_/, '')
      : '';
    setTemplateFormData({
      id: tpl.id || '',
      name: tpl.name || '',
      badge: tpl.badge || 'Professional',
      description: tpl.description || '',
      tagline: tpl.tagline || '',
      preview_image_url: tpl.preview_image_url || '',
      download_url: tpl.download_url || '',
      uploaded_file_name: existingFileName,
      ats_score: tpl.ats_score || '98/100',
      best_for: tpl.best_for || 'Software Engineers, Freshers, All Domains',
      preview_accent: tpl.preview_accent || '#F97316',
      is_active: tpl.is_active ?? true,
    });
    setTemplateActionFeedback(null);
    setIsTemplateModalOpen(true);
  };

  const handlePreFillSample = (sampleNum = 1) => {
    setTemplateFormData({
      id: `template-${sampleNum}`,
      name: `Template ${sampleNum}`,
      badge: 'Professional',
      description: 'Ready-to-use professional resume format',
      tagline: 'Standard single-column layout preferred by tech recruiters and ATS systems.',
      preview_image_url: '',
      download_url: '',
      uploaded_file_name: '',
      ats_score: '98/100',
      best_for: 'Software Engineers, Backend Developers, DevOps',
      preview_accent: '#F97316',
      is_active: true,
    });
  };

  const [directUploading, setDirectUploading] = useState(false);

  const handleDirectFilesUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    try {
      setDirectUploading(true);
      const uploadedTemplates = [];
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) {
          alert(`File ${file.name} is too large (>25MB).`);
          continue;
        }
        const created = await adminService.directUploadTemplate(file);
        uploadedTemplates.push(created);
      }
      if (uploadedTemplates.length > 0) {
        setTemplatesList((prev) => [
          ...uploadedTemplates,
          ...prev.filter((t) => !uploadedTemplates.some((u) => u.id === t.id)),
        ]);
        setTemplateActionFeedback({
          type: 'success',
          text: `Success! ${uploadedTemplates.length} template(s) uploaded and immediately published to student portal!`,
        });
      }
    } catch (err) {
      console.error('Failed to directly upload template:', err);
      setTemplateActionFeedback({
        type: 'error',
        text: err.response?.data?.detail || 'Failed to upload template file. Please try again.',
      });
    } finally {
      setDirectUploading(false);
      e.target.value = '';
    }
  };

  const handleTemplateFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 25 * 1024 * 1024) {
      alert('Template file must be smaller than 25MB.');
      return;
    }

    try {
      setTemplateFileUploading(true);
      const res = await adminService.uploadTemplateFile(file);
      const downloadUrl = res.download_url;

      const cleanFileName = file.name
        .replace(/\.[^/.]+$/, '')
        .replace(/[-_.]+/g, ' ')
        .trim();
      const suggestedName = cleanFileName
        .split(' ')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      const suggestedId = file.name
        .replace(/\.[^/.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-');
      const ext = file.name.split('.').pop().toUpperCase();

      setTemplateFormData((prev) => ({
        ...prev,
        download_url: downloadUrl,
        uploaded_file_name: file.name,
        name: suggestedName || 'Resume Template',
        id: suggestedId || 'custom-template',
        badge: prev.badge?.trim() ? prev.badge : 'ATS-Friendly',
        description: `Ready-to-use ${ext} resume template format ready for student download and customisation.`,
      }));
    } catch (err) {
      console.error('Failed to upload template file to backend:', err);
      // Fallback: Read as data URL if server unreachable
      const reader = new FileReader();
      reader.onload = (event) => {
        setTemplateFormData((prev) => ({
          ...prev,
          download_url: event.target.result,
          uploaded_file_name: file.name,
          name: prev.name.trim() ? prev.name : file.name.replace(/\.[^/.]+$/, ''),
          description: prev.description.trim() ? prev.description : 'Ready-to-use professional resume template format.',
        }));
      };
      reader.readAsDataURL(file);
    } finally {
      setTemplateFileUploading(false);
    }
  };

  const handleTemplateImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert('Please upload an image smaller than 5MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      setTemplateFormData((prev) => ({
        ...prev,
        preview_image_url: event.target.result,
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveTemplate = async (e) => {
    if (e && e.preventDefault) e.preventDefault();

    // Auto-resolve title and description if empty so user is never blocked
    const resolvedName = templateFormData.name.trim() ||
      (templateFormData.uploaded_file_name
        ? templateFormData.uploaded_file_name.replace(/\.[^/.]+$/, '').replace(/[-_.]+/g, ' ').trim()
        : 'Resume Template');

    const resolvedBadge = templateFormData.badge.trim() || 'Professional';
    const resolvedDesc = templateFormData.description.trim() ||
      (templateFormData.uploaded_file_name
        ? `Ready-to-use ${templateFormData.uploaded_file_name.split('.').pop().toUpperCase()} resume template format.`
        : 'Ready-to-use professional resume template format.');

    try {
      setTemplateFormSubmitting(true);
      const generatedId = templateFormData.id.trim()
        ? templateFormData.id.trim().toLowerCase().replace(/\s+/g, '-')
        : resolvedName.toLowerCase().replace(/[^a-z0-9]+/g, '-');

      const payload = {
        ...templateFormData,
        name: resolvedName,
        badge: resolvedBadge,
        description: resolvedDesc,
        id: generatedId || 'custom-template',
      };

      if (editingTemplate) {
        await adminService.updateTemplate(editingTemplate.id, payload);
        setTemplateActionFeedback({ type: 'success', text: 'Template updated successfully!' });
      } else {
        const created = await adminService.createTemplate(payload);
        setTemplateActionFeedback({ type: 'success', text: 'Template registered and published to Student Portal!' });
        if (created) {
          setTemplatesList((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);
        }
      }

      fetchTemplates();
      setTimeout(() => {
        setIsTemplateModalOpen(false);
        setTemplateActionFeedback(null);
        setEditingTemplate(null);
      }, 1000);
    } catch (err) {
      console.error('Template save failed:', err);
      setTemplateActionFeedback({
        type: 'error',
        text: err.response?.data?.detail || 'Failed to save template. Please check inputs and try again.',
      });
    } finally {
      setTemplateFormSubmitting(false);
    }
  };

  const handleToggleTemplateStatus = async (templateId) => {
    try {
      await adminService.toggleTemplateStatus(templateId);
      setTemplatesList((prev) =>
        prev.map((t) => (t.id === templateId ? { ...t, is_active: !t.is_active } : t))
      );
    } catch (err) {
      showError(err, 'Could not change the template status.');
    }
  };

  const handleDeleteTemplate = async (templateId, name) => {
    if (!window.confirm(`Permanently remove template '${name}' (${templateId})?`)) return;
    try {
      await adminService.deleteTemplate(templateId);
      setTemplatesList((prev) => prev.filter((t) => t.id !== templateId));
    } catch (err) {
      showError(err, 'Could not delete the template.');
    }
  };

  const handleSeedScreenshotTemplates = async () => {
    try {
      setLoadingTemplates(true);
      await adminService.seedDefaultTemplates();
      await fetchTemplates();
    } catch (err) {
      showError(err, 'Could not add the sample templates.');
    } finally {
      setLoadingTemplates(false);
    }
  };

  const handleClearAllTemplates = async () => {
    if (!window.confirm('Are you sure you want to delete ALL templates? The catalog will be completely empty.')) return;
    try {
      setLoadingTemplates(true);
      await adminService.clearAllTemplates();
      setTemplatesList([]);
    } catch (err) {
      showError(err, 'Could not clear the templates.');
    } finally {
      setLoadingTemplates(false);
    }
  };

  // Filtered lists
  const filteredQueue = useMemo(() => {
    if (!projectSearchQuery.trim()) return queue;
    const q = projectSearchQuery.toLowerCase();
    return queue.filter(
      (p) =>
        p.title?.toLowerCase().includes(q) ||
        p.domain?.toLowerCase().includes(q) ||
        p.author_name?.toLowerCase().includes(q)
    );
  }, [queue, projectSearchQuery]);

  const filteredStudents = useMemo(() => {
    if (!studentSearchQuery.trim()) return studentsList;
    const q = studentSearchQuery.toLowerCase();
    return studentsList.filter(
      (s) =>
        s.full_name?.toLowerCase().includes(q) ||
        s.email?.toLowerCase().includes(q) ||
        s.university?.toLowerCase().includes(q)
    );
  }, [studentsList, studentSearchQuery]);

  const filteredTemplates = useMemo(() => {
    const excluded = new Set([
      'classic-tech',
      'modern-minimal',
      'research-academic',
      'compact-dense',
      'template-1',
      'template-2',
      'template-3',
    ]);
    return templatesList.filter((t) => {
      if (excluded.has((t.id || '').toLowerCase())) return false;
      if (templateStatusFilter === 'ACTIVE' && t.is_active === false) return false;
      if (templateStatusFilter === 'INACTIVE' && t.is_active !== false) return false;
      if (templateSearchQuery.trim()) {
        const q = templateSearchQuery.toLowerCase();
        const matchesName = (t.name || '').toLowerCase().includes(q);
        const matchesBadge = (t.badge || '').toLowerCase().includes(q);
        const matchesDesc = (t.description || '').toLowerCase().includes(q);
        return matchesName || matchesBadge || matchesDesc;
      }
      return true;
    });
  }, [templatesList, templateStatusFilter, templateSearchQuery]);

  return (
    <div className="max-w-7xl mx-auto space-y-8 pb-16">
      {pageError && (
        <Alert variant="danger" onClose={() => setPageError('')} className="fixed bottom-4 right-4 z-50 w-[calc(100%-2rem)] max-w-md shadow-lg">
          {pageError}
        </Alert>
      )}
      {/* Console Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-brand-primary/10 text-brand-primary">
              Admin Governance Console
            </span>
            <span className="text-xs text-slate-500">Live Management</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 mt-1">
            Admin Control Center
          </h1>
          <p className="text-sm text-slate-500">
            Moderate student projects with email feedback, manage opportunities, inspect students, and configure ATS templates.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            fetchStats();
            if (activeTab === 'projects' || activeTab === 'overview') fetchQueue();
            if (activeTab === 'jobs') fetchJobs();
            if (activeTab === 'students') fetchStudents();
            if (activeTab === 'templates') fetchTemplates();
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-brand-border rounded-xl shadow-xs hover:bg-slate-50 transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingQueue || loadingJobs ? 'animate-spin' : ''}`} />
          Refresh Console
        </button>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Pending Submissions */}
        <div
          onClick={() => handleTabChange('projects')}
          className={`p-5 rounded-2xl border transition cursor-pointer ${
            activeTab === 'projects'
              ? 'bg-amber-50/60 border-amber-300 ring-2 ring-amber-200/50 shadow-md'
              : 'bg-white border-brand-border shadow-xs hover:border-amber-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-700 uppercase tracking-wider">
              Pending Submissions
            </span>
            <div className="p-2 rounded-lg bg-amber-100 text-amber-700">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">
            {loadingStats ? '...' : stats.pending_submissions}
          </div>
          <span className="text-xs text-amber-700 font-medium mt-1 inline-block">
            Moderate & publish with comments
          </span>
        </div>

        {/* Published Projects */}
        <div
          onClick={() => {
            setProjectStatusFilter('Published');
            handleTabChange('projects');
          }}
          className="p-5 bg-white rounded-2xl border border-brand-border shadow-xs hover:border-emerald-200 cursor-pointer transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">
              Published Projects
            </span>
            <div className="p-2 rounded-lg bg-emerald-100 text-emerald-600">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">
            {loadingStats ? '...' : stats.published_projects}
          </div>
          <span className="text-xs text-slate-500 mt-1 inline-block">Live in student catalog</span>
        </div>

        {/* Total Students */}
        <div
          onClick={() => handleTabChange('students')}
          className={`p-5 rounded-2xl border transition cursor-pointer ${
            activeTab === 'students'
              ? 'bg-blue-50/60 border-blue-300 ring-2 ring-blue-200/50 shadow-md'
              : 'bg-white border-brand-border shadow-xs hover:border-blue-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-brand-primary uppercase tracking-wider">
              Registered Students
            </span>
            <div className="p-2 rounded-lg bg-brand-primary/10 text-brand-primary">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">
            {loadingStats ? '...' : stats.total_students}
          </div>
          <span className="text-xs text-slate-500 mt-1 inline-block">Students and contributors</span>
        </div>

        {/* Total Jobs */}
        <div
          onClick={() => handleTabChange('jobs')}
          className={`p-5 rounded-2xl border transition cursor-pointer ${
            activeTab === 'jobs'
              ? 'bg-blue-50/60 border-blue-300 ring-2 ring-blue-200/50 shadow-md'
              : 'bg-white border-brand-border shadow-xs hover:border-blue-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-blue-700 uppercase tracking-wider">
              Total Opportunities
            </span>
            <div className="p-2 rounded-lg bg-blue-100 text-blue-600">
              <Briefcase className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">
            {loadingStats ? '...' : stats.total_jobs}
          </div>
          <span className="text-xs text-slate-500 mt-1 inline-block">Jobs & internships</span>
        </div>
      </div>

      <AccountBreakdown stats={stats} loading={loadingStats} />

      {/* Main Tabbed Interface Navigation */}
      <div className="border-b border-brand-border flex items-center gap-3 overflow-x-auto pb-px">
        {[
          { id: 'overview', label: 'Console Overview', icon: LayoutDashboard },
          { id: 'projects', label: `Moderate Projects (${stats.pending_submissions})`, icon: Clock },
          { id: 'jobs', label: `Manage Jobs (${stats.total_jobs})`, icon: Briefcase },
          { id: 'students', label: `Students Directory (${stats.total_students})`, icon: Users },
          { id: 'templates', label: 'Resume Templates', icon: FileText },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-all whitespace-nowrap ${
                active
                  ? 'border-brand-primary text-brand-primary'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: OVERVIEW & PROJECTS MODERATION QUEUE */}
      {/* ========================================================================= */}
      {(activeTab === 'overview' || activeTab === 'projects') && (
        <div className="bg-white rounded-2xl border border-brand-border shadow-xs overflow-hidden space-y-0">
          <div className="p-5 border-b border-brand-border flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-slate-50/50">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-500" />
                Project Submission Review Queue
              </h2>
              <p className="text-xs text-slate-500">
                Audit student code, review demo links, publish projects, or reject with feedback notes sent directly to student email.
              </p>
            </div>

            {/* Status Tabs & Search */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs font-medium">
                {['Submitted', 'Changes Requested', 'Rejected', 'All'].map((s) => (
                  <button
                    key={s}
                    onClick={() => setProjectStatusFilter(s)}
                    className={`px-3 py-1.5 rounded-md transition-all ${
                      projectStatusFilter === s
                        ? 'bg-white text-slate-900 shadow-xs font-bold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {s === 'Submitted' ? 'Pending' : s}
                  </button>
                ))}
              </div>

              <div className="relative min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  aria-label="Search submissions"
                  type="text"
                  placeholder="Search submissions..."
                  value={projectSearchQuery}
                  onChange={(e) => setProjectSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-brand-border rounded-lg focus:outline-none focus:ring-1 focus:ring-brand-primary"
                />
              </div>
            </div>
          </div>

          {/* Table */}
          {loadingQueue ? (
            <div className="p-12 text-center space-y-2">
              <RefreshCw className="w-6 h-6 text-brand-primary animate-spin mx-auto" />
              <p className="text-xs text-slate-500">Loading project queue...</p>
            </div>
          ) : filteredQueue.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">No project submissions in this view</p>
              <p className="text-xs text-slate-500">All submissions have been reviewed or no projects match filter.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase font-semibold border-b border-brand-border">
                  <tr>
                    <th className="px-5 py-3.5">Project Title</th>
                    <th className="px-5 py-3.5">Author</th>
                    <th className="px-5 py-3.5">Domain</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5">Submitted</th>
                    <th className="px-5 py-3.5 text-right">Review Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredQueue.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-4">
                        <div className="font-semibold text-slate-900 line-clamp-1">{p.title}</div>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">/{p.slug}</div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="font-medium text-slate-800">{p.author_name || 'Student'}</div>
                        <div className="text-[11px] text-slate-500">{p.owner_email || 'student@university.edu'}</div>
                      </td>
                      <td className="px-5 py-4">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium text-[11px]">
                          {p.domain}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <Badge
                          variant={
                            p.status === 'Published'
                              ? 'published'
                              : p.status === 'Submitted'
                              ? 'submitted'
                              : p.status === 'Changes Requested'
                              ? 'changesRequested'
                              : 'rejected'
                          }
                          size="sm"
                        >
                          {p.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-4 text-slate-500 text-[11px]">
                        {new Date(p.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenReview(p)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-primary text-white text-xs font-semibold hover:bg-brand-primary-hover shadow-2xs transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Review & Moderate</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: JOBS MANAGEMENT */}
      {/* ========================================================================= */}
      {activeTab === 'jobs' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="font-display font-bold text-xl text-slate-900 flex items-center gap-2">
                <Briefcase className="w-5 h-5 text-blue-600" />
                Opportunities & Job Postings
              </h2>
              <p className="text-xs text-slate-500">
                Post new roles with full requirements, edit listings, unpublish/publish, or delete opportunities.
              </p>
            </div>

            <Button
              variant="primary"
              size="sm"
              leftIcon={Plus}
              onClick={handleOpenCreateJob}
              className="shadow-sm"
            >
              Post New Opportunity
            </Button>
          </div>

          {/* Filter Bar */}
          <div className="bg-white p-4 rounded-xl border border-brand-border shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-xs font-semibold text-slate-500">Status:</span>
              <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs font-medium">
                {['all', 'active', 'inactive'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setJobStatusFilter(st)}
                    className={`px-3 py-1 rounded-md capitalize transition ${
                      jobStatusFilter === st ? 'bg-white text-slate-900 shadow-xs font-bold' : 'text-slate-500'
                    }`}
                  >
                    {st === 'active' ? 'Published' : st === 'inactive' ? 'Unpublished' : 'All'}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                aria-label="Search jobs"
                type="text"
                placeholder="Search jobs by title or company..."
                value={jobSearchInput}
                onChange={(e) => setJobSearchInput(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-brand-border rounded-lg focus:outline-none focus:ring-1 focus:ring-brand-primary"
              />
            </div>
          </div>

          {/* Jobs Table */}
          <div className="bg-white rounded-2xl border border-brand-border shadow-xs overflow-hidden">
            {loadingJobs ? (
              <div className="p-12 text-center space-y-2">
                <RefreshCw className="w-6 h-6 text-brand-primary animate-spin mx-auto" />
                <p className="text-xs text-slate-500">Loading jobs catalog...</p>
              </div>
            ) : jobsList.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Briefcase className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">No opportunities found</p>
                <p className="text-xs text-slate-500">Click "Post New Opportunity" above to create a listing.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-semibold border-b border-brand-border">
                    <tr>
                      <th className="px-5 py-3.5">Role & Company</th>
                      <th className="px-5 py-3.5">Domain</th>
                      <th className="px-5 py-3.5">Type & Mode</th>
                      <th className="px-5 py-3.5">Compensation</th>
                      <th className="px-5 py-3.5">Application Window</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {jobsList.map((job) => (
                      <tr key={job.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-4">
                          <div className="font-bold text-slate-900">{job.title}</div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                            <Building className="w-3 h-3 text-slate-400" />
                            <span>{job.company_name}</span>
                            <span>•</span>
                            <MapPin className="w-3 h-3 text-slate-400" />
                            <span>{job.location || 'Remote'}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                            {job.domain}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-slate-600">
                          <div>{job.job_type}</div>
                          <div className="text-[11px] text-slate-500">{job.work_mode}</div>
                          <div className="mt-1 flex items-center gap-1">
                            {job.application_method === 'GOOGLE_FORM' && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-orange-50 text-orange-700 border border-orange-200">
                                Google Form
                              </span>
                            )}
                            {job.application_method === 'EMAIL' && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                Recruiter Email
                              </span>
                            )}
                            {job.application_method === 'EXTERNAL_URL' && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                External URL
                              </span>
                            )}
                            {(!job.application_method || job.application_method === 'INTERNAL') && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-brand-primary/10 text-brand-primary border border-brand-primary/20">
                                Internal
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-slate-700 font-medium">
                          {formatSalary(job.stipend_or_salary) ? (
                            <span className="text-emerald-700 font-semibold">{formatSalary(job.stipend_or_salary)}</span>
                          ) : (
                            <span className="text-slate-500 italic text-[11px]">Not Disclosed</span>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex flex-col gap-1 text-[11px]">
                            <div className="flex items-center gap-1.5 text-slate-700">
                              <span className="text-[10px] uppercase font-bold text-slate-500">Start:</span>
                              <span className="font-medium">
                                {formatStartDate(job.application_start_date).label}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] uppercase font-bold text-slate-500">Expiry:</span>
                              <span
                                className={`font-medium ${
                                  formatDeadline(job.deadline).isExpired ? 'text-red-600 font-semibold' : 'text-slate-700'
                                }`}
                              >
                                {job.deadline ? formatDeadline(job.deadline).label : 'Rolling'}
                              </span>
                            </div>
                            <div className="pt-0.5">
                              {(() => {
                                const windowInfo = formatApplicationWindow(job.application_start_date, job.deadline);
                                return (
                                  <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${windowInfo.badge.colorClass}`}>
                                    {windowInfo.badge.label}
                                  </span>
                                );
                              })()}
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              job.is_active
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {job.is_active ? '● Published' : '○ Unpublished'}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Link
                              to={`/admin/jobs/${job.id}/applicants`}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:text-brand-primary hover:border-brand-primary/40 transition"
                              title="See who applied through AspirePath"
                            >
                              <Users className="w-4 h-4" aria-hidden="true" />
                              {applicantCounts[job.id] || 0}
                              <span className="sr-only"> applicants</span>
                            </Link>

                            {/* Toggle Publish / Unpublish */}
                            <button
                              type="button"
                              onClick={() => handleToggleJobStatus(job.id)}
                              className={`p-1.5 rounded-lg border transition ${
                                job.is_active
                                  ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                  : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                              }`}
                              title={job.is_active ? 'Unpublish Job' : 'Publish Job'}
                            >
                              {job.is_active ? (
                                <ToggleRight className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <ToggleLeft className="w-4 h-4 text-slate-400" />
                              )}
                            </button>

                            {/* Edit */}
                            <button
                              type="button"
                              onClick={() => handleOpenEditJob(job)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-brand-primary hover:border-brand-primary/40 transition"
                              title="Edit Job"
                            >
                              <Edit className="w-4 h-4" />
                            </button>

                            {/* Delete */}
                            <button
                              type="button"
                              onClick={() => handleDeleteJob(job.id, job.title)}
                              className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 transition"
                              title="Delete Job"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: STUDENTS DIRECTORY */}
      {/* ========================================================================= */}
      {activeTab === 'students' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="font-display font-bold text-xl text-slate-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-brand-primary" />
                Registered Students Directory
              </h2>
              <p className="text-xs text-slate-500">
                Inspect registered student accounts, universities, project portfolios, and technical skills.
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                aria-label="Search students"
                type="text"
                placeholder="Search by student name, email, university..."
                value={studentSearchInput}
                onChange={(e) => setStudentSearchInput(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-brand-border rounded-lg focus:outline-none focus:ring-1 focus:ring-brand-primary shadow-xs"
              />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-brand-border shadow-xs overflow-hidden">
            {loadingStudents ? (
              <div className="p-12 text-center space-y-2">
                <RefreshCw className="w-6 h-6 text-brand-primary animate-spin mx-auto" />
                <p className="text-xs text-slate-500">Loading students directory...</p>
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Users className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">No students matched</p>
                <p className="text-xs text-slate-500">Try adjusting your search query.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-semibold border-b border-brand-border">
                    <tr>
                      <th className="px-5 py-3.5 w-1/4 min-w-[220px]">Student Profile</th>
                      <th className="px-5 py-3.5 min-w-[190px]">University & Degree</th>
                      <th className="px-5 py-3.5 whitespace-nowrap">Projects Submitted</th>
                      <th className="px-5 py-3.5 min-w-[170px]">Top Skills</th>
                      <th className="px-5 py-3.5 text-right whitespace-nowrap">Portfolio Link</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-4">
                          <div className="font-bold text-slate-900 flex items-center gap-2">
                            <span>{s.full_name}</span>
                            {s.username && (
                              <span className="text-[11px] text-slate-500 font-normal">@{s.username}</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <Mail className="w-3 h-3 text-slate-400" />
                            <span>{s.email}</span>
                          </div>
                          {s.headline && (
                            <div className="text-[11px] text-brand-primary font-medium mt-0.5 line-clamp-1">
                              {s.headline}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4 text-slate-700">
                          <div className="font-medium flex items-center gap-1.5">
                            <GraduationCap className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{s.university || 'University not specified'}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {s.degree || 'B.S. Computer Science'} {s.graduation_year ? `(${s.graduation_year})` : ''}
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 text-brand-primary font-bold text-xs border border-blue-200">
                            {s.projects_count} {s.projects_count === 1 ? 'Project' : 'Projects'}
                          </span>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex flex-wrap gap-1 max-w-xs">
                            {(s.skills || []).slice(0, 3).map((sk) => (
                              <span
                                key={sk}
                                className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium"
                              >
                                {sk}
                              </span>
                            ))}
                            {(s.skills || []).length > 3 && (
                              <span className="text-[10px] text-slate-500 self-center">
                                +{(s.skills || []).length - 3}
                              </span>
                            )}
                            {(!s.skills || s.skills.length === 0) && (
                              <span className="text-[11px] text-slate-500 italic">None specified</span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-right">
                          {s.is_active === false ? (
                            <span
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200"
                              title="This student portfolio is currently inactive"
                            >
                              Portfolio Inactive
                            </span>
                          ) : s.username && s.username.trim() ? (
                            <Link
                              to={`/u/${encodeURIComponent(s.username.trim().replace(/^@+/, ''))}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-primary hover:text-brand-dark hover:underline transition-colors"
                              title={`View ${s.full_name}'s public portfolio`}
                            >
                              <span>Public Portfolio</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                          ) : (
                            <span
                              className="text-slate-500 text-xs italic"
                              title="No public handle configured"
                            >
                              No public handle
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: RESUME TEMPLATES MANAGEMENT */}
      {/* ========================================================================= */}
      {activeTab === 'templates' && (
        <div className="space-y-6">
          {/* Top Bar with Clear Header and Action Controls */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-brand-veryLight text-brand-primary border border-brand-border">
                  Candidate Catalog
                </span>
                <span className="text-xs text-slate-500">Total: {templatesList.length} templates</span>
              </div>
              <h2 className="font-display font-bold text-2xl text-slate-900 flex items-center gap-2 mt-1">
                <FileText className="w-6 h-6 text-brand-primary" />
                Resume Templates Manager
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-2xl leading-relaxed">
                Add and customize the resume templates available to candidates. Each template card features a 
                <strong> Title</strong>, <strong>Category Badge</strong> (e.g. Professional), <strong>Description</strong>, 
                <strong>Preview Mockup</strong>, and download actions.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to="/templates"
                target="_blank"
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors inline-flex items-center gap-1.5"
                title="Open Candidate Resume Templates Page"
              >
                <span>View Candidate Page</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>


              <button
                type="button"
                onClick={handleSeedScreenshotTemplates}
                disabled={loadingTemplates}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors disabled:opacity-60"
                title="Adds the six built-in templates (PDF and Word). Templates you already edited are kept."
              >
                Add built-in templates
              </button>

              {templatesList.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAllTemplates}
                  disabled={loadingTemplates}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-red-700 hover:bg-red-50 border border-red-200 transition-colors inline-flex items-center gap-1"
                  title="Clear all templates to start completely fresh"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear All</span>
                </button>
              )}

              <Button
                variant="primary"
                size="sm"
                leftIcon={Plus}
                onClick={handleOpenCreateTemplate}
                className="font-bold shadow-sm"
              >
                Add New Template
              </Button>
            </div>
          </div>

          {/* 1-Click Direct Template Upload Hero */}
          <div className="bg-brand-primary p-6 rounded-3xl text-white shadow-md flex flex-col md:flex-row md:items-center justify-between gap-5 border border-blue-400/30">
            <div className="space-y-1.5 max-w-2xl">
              <h3 className="text-lg font-bold tracking-tight text-white flex items-center gap-2">
                Upload Resume Templates
              </h3>
              <p className="text-xs text-blue-100 leading-relaxed">
                Directly upload resume template files (.pdf, .docx, .doc, image). They will <strong>automatically publish to the student portal</strong> with real document preview and direct candidate download, <em>no manual form entry required!</em>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <label className={`cursor-pointer px-5 py-3 rounded-2xl font-bold text-xs shadow-md transition-all inline-flex items-center gap-2 ${
                directUploading
                  ? 'bg-blue-200 text-blue-800 cursor-not-allowed'
                  : 'bg-white text-brand-primary hover:bg-blue-50 hover:scale-[1.02] active:scale-[0.98]'
              }`}>
                <Upload className={`w-4 h-4 ${directUploading ? 'animate-spin' : ''}`} />
                <span>{directUploading ? 'Uploading & Publishing...' : 'Upload Template File (.pdf, .docx)'}</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.doc,.zip,.tex,.odt,.rtf,.txt,.png,.jpg,.jpeg"
                  multiple
                  disabled={directUploading}
                  onChange={handleDirectFilesUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={handleOpenCreateTemplate}
                className="px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs border border-white/20 transition"
              >
                + Manual Form
              </button>
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                aria-label="Search templates"
                type="text"
                value={templateSearchQuery}
                onChange={(e) => setTemplateSearchQuery(e.target.value)}
                placeholder="Search templates by title, badge, or description..."
                className="w-full text-xs pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 font-medium">Filter:</span>
              {['ALL', 'ACTIVE', 'INACTIVE'].map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTemplateStatusFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    templateStatusFilter === f
                      ? 'bg-brand-primary text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f === 'ALL' ? 'All' : f === 'ACTIVE' ? 'Published' : 'Hidden'}
                </button>
              ))}
            </div>
          </div>

          {/* Loading Indicator */}
          {loadingTemplates && (
            <div className="py-16 text-center space-y-2">
              <div className="w-8 h-8 border-3 border-brand-border border-t-brand-primary rounded-full animate-spin mx-auto" />
              <p className="text-xs text-slate-500 font-medium">Refreshing catalog...</p>
            </div>
          )}

          {/* Empty Catalog State */}
          {!loadingTemplates && filteredTemplates.length === 0 && (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center space-y-4 max-w-xl mx-auto">
              <div className="w-14 h-14 bg-brand-veryLight text-brand-primary rounded-2xl flex items-center justify-center mx-auto">
                <FileText className="w-7 h-7" />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-base">No Templates Found</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  {templateSearchQuery.trim()
                    ? `No templates matching "${templateSearchQuery}". Try clearing search.`
                    : 'The resume templates catalog is currently empty. Upload your template files (.pdf, .docx) using the upload section above.'}
                </p>
              </div>

              <div className="pt-2 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={handleOpenCreateTemplate}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-brand-primary text-white hover:bg-brand-primaryHover shadow-sm transition"
                >
                  + Add New Template
                </button>
              </div>
            </div>
          )}

          {/* Cards Grid */}
          {!loadingTemplates && filteredTemplates.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredTemplates.map((tpl, index) => (
                <div
                  key={tpl.id || index}
                  className="bg-white rounded-2xl border border-slate-200 shadow-xs hover:shadow-lg transition-all overflow-hidden flex flex-col justify-between"
                >
                  {/* Top Bar with Status and Action Buttons */}
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        tpl.is_active !== false
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-300'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${tpl.is_active !== false ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                      {tpl.is_active !== false ? 'Published' : 'Hidden Draft'}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleTemplateStatus(tpl.id)}
                        className="p-1 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-200 transition"
                        title={tpl.is_active !== false ? 'Hide from candidates' : 'Publish to candidates'}
                      >
                        {tpl.is_active !== false ? <Eye className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5 text-slate-300" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenEditTemplate(tpl)}
                        className="p-1 rounded-lg text-blue-600 hover:text-blue-800 hover:bg-blue-50 transition"
                        title="Edit template details"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteTemplate(tpl.id, tpl.name)}
                        className="p-1 rounded-lg text-red-700 hover:text-red-800 hover:bg-red-50 transition"
                        title="Delete template"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Document Preview Mockup Box matching candidate view */}
                  <div className="h-64 bg-[#1e232a] relative overflow-hidden flex items-center justify-center p-3 border-b border-slate-200">
                    {tpl.preview_image_url ? (
                      <img
                        src={tpl.preview_image_url}
                        alt={tpl.name}
                        className="w-full h-full object-contain rounded shadow"
                      />
                    ) : (
                      <div className="w-full h-full bg-white rounded shadow-md p-3 text-[7px] text-slate-700 overflow-y-auto space-y-1.5 pointer-events-none select-none">
                        <div className="text-center pb-1 border-b border-slate-200">
                          <div className="font-extrabold text-[9px] text-slate-900 tracking-wider">
                            {tpl.name ? tpl.name.toUpperCase() : 'RESUME TEMPLATE'}
                          </div>
                          <div className="text-[6px] text-slate-500">
                            Mobile: +91 9391033355 | Email: student@example.com
                          </div>
                        </div>

                        <div>
                          <div className="font-bold text-[7px] uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-0.5">
                            PROFILE SUMMARY
                          </div>
                          <div className="text-[6px] text-slate-500 mt-0.5 leading-tight">
                            {tpl.description || 'Ready-to-use professional resume format'}
                          </div>
                        </div>

                        <div>
                          <div className="font-bold text-[7px] uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-0.5">
                            EDUCATION
                          </div>
                          <div className="flex justify-between items-center text-[6.5px] text-slate-800 font-semibold mt-0.5">
                            <span>University of Technology</span>
                            <span>CGPA: 8.5/10</span>
                          </div>
                        </div>

                        <div>
                          <div className="font-bold text-[7px] uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-0.5">
                            TECHNICAL SKILLS
                          </div>
                          <div className="text-[6px] text-slate-600 mt-0.5">
                            Python, JavaScript, React, Node.js, SQL, Git
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Card Content Information */}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <h3 className="font-bold text-base text-slate-900">{tpl.name}</h3>
                      <div className="mt-1.5">
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold bg-brand-veryLight text-brand-primary border border-brand-border">
                          {tpl.badge || 'Professional'}
                        </span>
                        <span className="ml-2 text-xs text-slate-500">{tpl.download_count ?? 0} {tpl.download_count === 1 ? 'download' : 'downloads'}</span>
                      </div>
                      <p className="mt-2 text-xs text-slate-500 leading-relaxed line-clamp-2">
                        {tpl.description || 'Ready-to-use professional resume format'}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                      <span>ID: <code className="font-mono text-slate-600">{tpl.id}</code></span>
                      <button
                        type="button"
                        onClick={() => handleOpenEditTemplate(tpl)}
                        className="text-xs font-bold text-[#F97316] hover:underline"
                      >
                        Edit Details →
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: PROJECT REVIEW & MODERATION (With Student Email Dispatch) */}
      {/* ========================================================================= */}
      {selectedProject && (
        <Modal
          isOpen={Boolean(selectedProject)}
          onClose={() => setSelectedProject(null)}
          title={`Review Submission: ${selectedProject.title}`}
          size="xl"
        >
          <div className="space-y-6 text-xs max-h-[75vh] overflow-y-auto pr-1">
            {moderationFeedback && (
              <Alert
                variant={moderationFeedback.type}
                title="Moderation Feedback Dispatched"
                className="mb-4"
              >
                {moderationFeedback.text}
              </Alert>
            )}

            {/* Email dispatch alert note */}
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 flex items-center gap-2.5">
              <Mail className="w-4 h-4 text-brand-primary shrink-0" />
              <span>
                <strong>Automated Notification:</strong> When you approve, reject, or request changes, your reviewer feedback comments will be automatically emailed to <strong>{selectedProject.owner_email || 'the student'}</strong>.
              </span>
            </div>

            {/* Metadata Overview */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <span className="text-[10px] text-slate-500 uppercase font-bold">Author</span>
                <p className="font-semibold text-slate-800">{selectedProject.author_name || 'Student'}</p>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 uppercase font-bold">Domain</span>
                <p className="font-semibold text-slate-800">{selectedProject.domain}</p>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 uppercase font-bold">Difficulty</span>
                <p className="font-semibold text-slate-800">{selectedProject.difficulty}</p>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 uppercase font-bold">Estimated Time</span>
                <p className="font-semibold text-slate-800">{selectedProject.estimated_duration || '2-3 weeks'}</p>
              </div>
            </div>

            {/* Problem Statement & Description */}
            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 text-sm">Short Description</h4>
              <p className="text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed">
                {selectedProject.short_description}
              </p>
            </div>

            {selectedProject.problem_statement && (
              <div className="space-y-2">
                <h4 className="font-bold text-slate-900 text-sm">Problem Statement & Objectives</h4>
                <p className="text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed">
                  {selectedProject.problem_statement}
                </p>
              </div>
            )}

            {/* Tech Stack */}
            <div>
              <h4 className="font-bold text-slate-900 text-sm mb-2">Technologies Used</h4>
              <div className="flex flex-wrap gap-1.5">
                {(selectedProject.tech_stack || []).map((t) => (
                  <span key={t} className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-medium text-xs">
                    {t}
                  </span>
                ))}
              </div>
            </div>

            {/* Links and Code Verification */}
            <div className="flex flex-wrap gap-3 pt-2">
              {selectedProject.live_demo_url && (
                <a
                  href={selectedProject.live_demo_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 hover:bg-slate-200 font-semibold"
                >
                  <Globe className="w-3.5 h-3.5 text-brand-primary" />
                  <span>Open Live Demo</span>
                </a>
              )}
              {selectedProject.github_url && (
                <a
                  href={selectedProject.github_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 hover:bg-slate-200 font-semibold"
                >
                  <Github className="w-3.5 h-3.5" />
                  <span>Inspect GitHub Repository</span>
                </a>
              )}
              {selectedProject.zip_download_url && (
                <a
                  href={selectedProject.zip_download_url}
                  download
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-brand-primary border border-blue-200 font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Submitted Source ZIP</span>
                </a>
              )}
            </div>

            {/* Reviewer Comments & Feedback (REQUIRED FOR REJECTION) */}
            <div className="space-y-2 pt-3 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <label htmlFor="admin-review-feedback" className="block font-bold text-slate-900 text-sm">
                  Reviewer Feedback / Rejection Comments
                </label>
                <span className="text-[11px] text-amber-700 font-medium">
                  *Required if rejecting or requesting changes
                </span>
              </div>
              <textarea
                id="admin-review-feedback"
                rows={4}
                value={reviewerNotes}
                onChange={(e) => setReviewerNotes(e.target.value)}
                placeholder="Write specific feedback for the student (e.g., 'Please include unit tests and fix broken demo link before resubmitting')..."
                className="w-full text-xs p-3.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-brand-primary leading-relaxed"
              />
            </div>

            {/* Actions Bar */}
            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="w-full sm:w-auto px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium"
              >
                Close Without Action
              </button>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  disabled={moderating}
                  onClick={() => handleModerate('reject')}
                  className="px-4 py-2 rounded-xl bg-red-50 text-red-700 hover:bg-red-100 font-bold border border-red-200 disabled:opacity-50 transition"
                >
                  Reject & Email Feedback
                </button>

                <button
                  type="button"
                  disabled={moderating}
                  onClick={() => handleModerate('request_changes')}
                  className="px-4 py-2 rounded-xl bg-amber-50 text-amber-800 hover:bg-amber-100 font-bold border border-amber-200 disabled:opacity-50 transition"
                >
                  Request Changes
                </button>

                <button
                  type="button"
                  disabled={moderating}
                  onClick={() => handleModerate('approve')}
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 font-bold shadow-sm disabled:opacity-50 transition"
                >
                  Publish & Approve
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: CREATE / EDIT JOB OPPORTUNITY */}
      {/* ========================================================================= */}
      {isJobModalOpen && (
        <Modal
          isOpen={isJobModalOpen}
          onClose={() => setIsJobModalOpen(false)}
          title={editingJob ? `Edit Job: ${editingJob.title}` : 'Post New Job Opportunity'}
          size="lg"
        >
          <form onSubmit={handleSaveJob} className="space-y-4 text-xs max-h-[75vh] overflow-y-auto pr-1">
            {jobActionFeedback && (
              <Alert variant={jobActionFeedback.type} className="mb-3">
                {jobActionFeedback.text}
              </Alert>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="admin-job-title" className="block font-semibold text-slate-700 mb-1">Job Title *</label>
                <input
                  id="admin-job-title"
                  type="text"
                  required
                  value={jobFormData.title}
                  onChange={(e) => setJobFormData({ ...jobFormData, title: e.target.value })}
                  placeholder="e.g. Junior Backend Engineer (Python)"
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-brand-primary"
                />
              </div>

              <div>
                <label htmlFor="admin-company-name" className="block font-semibold text-slate-700 mb-1">Company Name *</label>
                <input
                  id="admin-company-name"
                  type="text"
                  required
                  value={jobFormData.company_name}
                  onChange={(e) => setJobFormData({ ...jobFormData, company_name: e.target.value })}
                  placeholder="e.g. Stripe, Airbnb, NexusScale"
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-brand-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="admin-domain" className="block font-semibold text-slate-700 mb-1">Domain</label>
                <input
                  id="admin-domain"
                  type="text"
                  value={jobFormData.domain}
                  onChange={(e) => setJobFormData({ ...jobFormData, domain: e.target.value })}
                  placeholder="e.g. Web Development, AI/ML"
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="admin-job-type" className="block font-semibold text-slate-700 mb-1">Job Type</label>
                <select
                  id="admin-job-type"
                  value={jobFormData.job_type}
                  onChange={(e) => setJobFormData({ ...jobFormData, job_type: e.target.value })}
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Full-time">Full-time</option>
                  <option value="Internship">Internship</option>
                  <option value="Contract">Contract</option>
                  <option value="Part-time">Part-time</option>
                </select>
              </div>

              <div>
                <label htmlFor="admin-work-mode" className="block font-semibold text-slate-700 mb-1">Work Mode</label>
                <select
                  id="admin-work-mode"
                  value={jobFormData.work_mode}
                  onChange={(e) => setJobFormData({ ...jobFormData, work_mode: e.target.value })}
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Remote">Remote</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="Onsite">Onsite</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="admin-location" className="block font-semibold text-slate-700 mb-1">Location</label>
                <input
                  id="admin-location"
                  type="text"
                  value={jobFormData.location}
                  onChange={(e) => setJobFormData({ ...jobFormData, location: e.target.value })}
                  placeholder="e.g. Bengaluru, India or Remote"
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-brand-primary"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-slate-700">Stipend or Salary</label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-brand-primary select-none">
                    <input
                      type="checkbox"
                      checked={jobFormData.has_salary}
                      onChange={(e) =>
                        setJobFormData({
                          ...jobFormData,
                          has_salary: e.target.checked,
                          stipend_or_salary: e.target.checked ? jobFormData.stipend_or_salary : '',
                        })
                      }
                      className="w-3.5 h-3.5 text-brand-primary rounded focus:ring-0"
                    />
                    <span>Disclose Salary</span>
                  </label>
                </div>
                {jobFormData.has_salary ? (
                  <div>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-slate-500 font-bold text-xs select-none">
                        ₹
                      </span>
                      <input
                        aria-label="Stipend or salary"
                        type="text"
                        value={jobFormData.stipend_or_salary}
                        onChange={(e) => setJobFormData({ ...jobFormData, stipend_or_salary: e.target.value })}
                        placeholder="e.g. ₹50,000/mo or ₹8 - 12 LPA"
                        className="w-full text-xs pl-7 pr-2.5 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-brand-primary"
                      />
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Amount in Indian Rupees (INR). Uncheck "Disclose Salary" to hide.
                    </p>
                  </div>
                ) : (
                  <div className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-500 flex items-center justify-between">
                    <span className="italic">Not Disclosed (Hidden from card)</span>
                    <button
                      type="button"
                      onClick={() => setJobFormData({ ...jobFormData, has_salary: true })}
                      className="text-brand-primary font-semibold text-[11px] hover:underline"
                    >
                      + Add Salary
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="admin-job-skills" className="block font-semibold text-slate-700 mb-1">Skills Required (Comma separated)</label>
              <input
                id="admin-job-skills"
                type="text"
                value={jobFormData.skills_required}
                onChange={(e) => setJobFormData({ ...jobFormData, skills_required: e.target.value })}
                placeholder="Python, FastAPI, Docker, PostgreSQL, Redis"
                className="w-full text-xs p-2.5 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="admin-job-description" className="block font-semibold text-slate-700 mb-1">Job Description *</label>
              <textarea
                id="admin-job-description"
                rows={4}
                required
                value={jobFormData.description}
                onChange={(e) => setJobFormData({ ...jobFormData, description: e.target.value })}
                placeholder="Overview of the company, mission, and team context..."
                className="w-full text-xs p-2.5 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="admin-job-responsibilities" className="block font-semibold text-slate-700 mb-1">Responsibilities (One per line)</label>
                <textarea
                  id="admin-job-responsibilities"
                  rows={4}
                  value={jobFormData.responsibilities}
                  onChange={(e) => setJobFormData({ ...jobFormData, responsibilities: e.target.value })}
                  placeholder="Build high-throughput REST APIs&#10;Implement database query optimizations&#10;Collaborate with product designers"
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="admin-job-requirements" className="block font-semibold text-slate-700 mb-1">Requirements (One per line)</label>
                <textarea
                  id="admin-job-requirements"
                  rows={4}
                  value={jobFormData.requirements}
                  onChange={(e) => setJobFormData({ ...jobFormData, requirements: e.target.value })}
                  placeholder="Hands-on experience with Python or Node.js&#10;Familiarity with Docker and Git&#10;Pursuing or completed B.S. in Computer Science"
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            {/* CANDIDATE ELIGIBILITY */}
            <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-4">
              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5 text-brand-primary" />
                  Candidate Eligibility
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Specify graduation pass-out batch, candidate type, experience requirements, and degree qualifications. Leave any field unselected if not restricted.
                </p>
              </div>

              {/* A. Eligible Graduation Batches */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-semibold text-slate-700">
                    Graduation / Pass-out Year
                  </label>
                  {jobFormData.eligible_batches?.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setJobFormData({ ...jobFormData, eligible_batches: [] })}
                      className="text-[11px] text-slate-500 hover:text-red-600 font-medium"
                    >
                      Clear Batches
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ELIGIBLE_BATCH_OPTIONS.map((batch) => {
                    const isSelected = jobFormData.eligible_batches?.includes(batch);
                    return (
                      <button
                        key={batch}
                        type="button"
                        onClick={() => {
                          const current = jobFormData.eligible_batches || [];
                          if (batch === 'All Batches') {
                            setJobFormData({
                              ...jobFormData,
                              eligible_batches: isSelected ? [] : ['All Batches'],
                            });
                          } else {
                            let updated = current.filter((b) => b !== 'All Batches');
                            if (isSelected) {
                              updated = updated.filter((b) => b !== batch);
                            } else {
                              updated = [...updated, batch];
                            }
                            setJobFormData({
                              ...jobFormData,
                              eligible_batches: updated,
                            });
                          }
                        }}
                        className={`px-2.5 py-1 text-xs rounded-lg font-medium transition border cursor-pointer ${
                          isSelected
                            ? 'bg-brand-primary text-white border-brand-primary shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {batch}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-500 mt-1">
                  Click 'All Batches' for any graduation year, or select specific years. Unspecified allows all candidates.
                </p>
              </div>

              {/* B. Candidate Type */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-semibold text-slate-700">
                    Candidate Type
                  </label>
                  {jobFormData.candidate_type && (
                    <button
                      type="button"
                      onClick={() => setJobFormData({ ...jobFormData, candidate_type: '' })}
                      className="text-[11px] text-slate-500 hover:text-red-600 font-medium"
                    >
                      Clear Candidate Type
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {CANDIDATE_TYPE_OPTIONS.map((type) => {
                    const isSelected = jobFormData.candidate_type === type;
                    return (
                      <label
                        key={type}
                        className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer text-xs transition ${
                          isSelected
                            ? 'border-brand-primary bg-brand-primary/5 text-brand-primary font-bold'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="candidate_type"
                          checked={isSelected}
                          onChange={() => setJobFormData({ ...jobFormData, candidate_type: type })}
                          className="w-3.5 h-3.5 text-brand-primary focus:ring-0"
                        />
                        <span>{type}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-500 mt-1">
                  Select candidate profile requirements or leave unselected for Not Specified.
                </p>
              </div>

              {/* C. Experience Requirements */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-semibold text-slate-700">
                    Experience Requirements
                  </label>
                  {(jobFormData.experience_requirements || jobFormData.is_custom_experience) && (
                    <button
                      type="button"
                      onClick={() =>
                        setJobFormData({
                          ...jobFormData,
                          experience_requirements: '',
                          is_custom_experience: false,
                          custom_min_experience: '',
                          custom_max_experience: '',
                        })
                      }
                      className="text-[11px] text-slate-500 hover:text-red-600 font-medium cursor-pointer"
                    >
                      Clear Experience
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5">
                  {/* Not Specified option */}
                  <label
                    className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer text-xs transition ${
                      !jobFormData.experience_requirements && !jobFormData.is_custom_experience
                        ? 'border-brand-primary bg-brand-primary/5 text-brand-primary font-bold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="experience_requirements_option"
                      checked={!jobFormData.experience_requirements && !jobFormData.is_custom_experience}
                      onChange={() =>
                        setJobFormData({
                          ...jobFormData,
                          experience_requirements: '',
                          is_custom_experience: false,
                          custom_min_experience: '',
                          custom_max_experience: '',
                        })
                      }
                      className="w-3.5 h-3.5 text-brand-primary focus:ring-0"
                    />
                    <span>Not Specified</span>
                  </label>

                  {/* Preset options */}
                  {EXPERIENCE_REQUIREMENT_OPTIONS.map((opt) => {
                    const isSelected =
                      !jobFormData.is_custom_experience &&
                      jobFormData.experience_requirements === opt;
                    return (
                      <label
                        key={opt}
                        className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer text-xs transition ${
                          isSelected
                            ? 'border-brand-primary bg-brand-primary/5 text-brand-primary font-bold'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="experience_requirements_option"
                          checked={isSelected}
                          onChange={() =>
                            setJobFormData({
                              ...jobFormData,
                              experience_requirements: opt,
                              is_custom_experience: false,
                              custom_min_experience: '',
                              custom_max_experience: '',
                            })
                          }
                          className="w-3.5 h-3.5 text-brand-primary focus:ring-0"
                        />
                        <span>{opt}</span>
                      </label>
                    );
                  })}

                  {/* Custom Range option */}
                  <label
                    className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer text-xs transition ${
                      jobFormData.is_custom_experience
                        ? 'border-brand-primary bg-brand-primary/5 text-brand-primary font-bold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="experience_requirements_option"
                      checked={jobFormData.is_custom_experience}
                      onChange={() =>
                        setJobFormData({
                          ...jobFormData,
                          is_custom_experience: true,
                          experience_requirements: '',
                        })
                      }
                      className="w-3.5 h-3.5 text-brand-primary focus:ring-0"
                    />
                    <span>Custom Range</span>
                  </label>
                </div>

                {/* Custom Range Inputs */}
                {jobFormData.is_custom_experience && (
                  <div className="mt-2.5 p-3 rounded-xl bg-slate-100/70 border border-slate-200 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="admin-min-experience" className="block text-[11px] font-medium text-slate-700 mb-1">
                          Minimum Experience (Years) <span className="text-red-500">*</span>
                        </label>
                        <input
                          id="admin-min-experience"
                          type="number"
                          min="0"
                          step="1"
                          placeholder="e.g. 3"
                          value={jobFormData.custom_min_experience}
                          onChange={(e) =>
                            setJobFormData({ ...jobFormData, custom_min_experience: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary"
                        />
                      </div>
                      <div>
                        <label htmlFor="admin-max-experience" className="block text-[11px] font-medium text-slate-700 mb-1">
                          Maximum Experience (Years){' '}
                          <span className="text-slate-500 font-normal">
                            (Leave blank for{' '}
                            {jobFormData.custom_min_experience
                              ? `${jobFormData.custom_min_experience}+`
                              : 'X+'}{' '}
                            years)
                          </span>
                        </label>
                        <input
                          id="admin-max-experience"
                          type="number"
                          min="0"
                          step="1"
                          placeholder="e.g. 5 (or blank for 3+ years)"
                          value={jobFormData.custom_max_experience}
                          onChange={(e) =>
                            setJobFormData({ ...jobFormData, custom_max_experience: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary"
                        />
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-500">
                      Preview:{' '}
                      <span className="font-semibold text-slate-700">
                        {formatCustomExperience(
                          jobFormData.custom_min_experience,
                          jobFormData.custom_max_experience
                        ) || 'Please enter minimum experience'}
                      </span>
                    </p>
                  </div>
                )}

                <p className="text-[10px] text-slate-500 mt-1">
                  Specify required professional experience (e.g. Fresher, 3-5 Years, or 3+ Years) or leave Not Specified.
                </p>
              </div>

              {/* D. Eligible Qualifications */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-semibold text-slate-700">
                    Eligible Qualifications
                  </label>
                  {jobFormData.eligible_qualifications?.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setJobFormData({ ...jobFormData, eligible_qualifications: [] })}
                      className="text-[11px] text-slate-500 hover:text-red-600 font-medium"
                    >
                      Clear Qualifications
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ELIGIBLE_QUALIFICATION_OPTIONS.map((qual) => {
                    const isSelected = jobFormData.eligible_qualifications?.includes(qual);
                    return (
                      <button
                        key={qual}
                        type="button"
                        onClick={() => {
                          const current = jobFormData.eligible_qualifications || [];
                          const updated = isSelected
                            ? current.filter((q) => q !== qual)
                            : [...current, qual];
                          setJobFormData({
                            ...jobFormData,
                            eligible_qualifications: updated,
                          });
                        }}
                        className={`px-2.5 py-1 text-xs rounded-lg font-medium transition border cursor-pointer ${
                          isSelected
                            ? 'bg-brand-primary text-white border-brand-primary shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {qual}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-500 mt-1">
                  Select applicable degrees or leave unselected for Not Specified.
                </p>
              </div>
            </div>

            {/* APPLICATION METHOD CONFIGURATION */}
            <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3.5">
              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-brand-primary" />
                  Application Method & Candidate Destination *
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Choose how students submit their application for this opportunity.
                </p>
              </div>

              <div>
                <label htmlFor="admin-application-method" className="block font-semibold text-slate-700 mb-1">
                  Application Method
                </label>
                <select
                  id="admin-application-method"
                  value={jobFormData.application_method}
                  onChange={(e) =>
                    setJobFormData({
                      ...jobFormData,
                      application_method: e.target.value,
                    })
                  }
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-brand-primary font-medium text-slate-800"
                >
                  <option value="INTERNAL">Apply on AspirePath (Internal Application)</option>
                  <option value="GOOGLE_FORM">External Google Form</option>
                  <option value="EMAIL">Recruiter Email</option>
                  <option value="EXTERNAL_URL">External Application Website</option>
                </select>
              </div>

              {/* 1. INTERNAL APPLICATION */}
              {jobFormData.application_method === 'INTERNAL' && (
                <div className="p-3 bg-white rounded-xl border border-brand-primary/20 text-xs space-y-1.5">
                  <div className="flex items-center gap-2 text-brand-primary font-semibold text-[11px]">
                    <Workflow className="w-4 h-4 text-brand-primary shrink-0" />
                    <span>Internal AspirePath Workflow</span>
                  </div>
                  <p className="text-slate-600 leading-relaxed text-[11px]">
                    Candidates apply directly through AspirePath using their verified student profile and projects. Applications are tracked in the student pipeline.
                  </p>
                </div>
              )}

              {/* 2. EXTERNAL GOOGLE FORM */}
              {jobFormData.application_method === 'GOOGLE_FORM' && (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="admin-google-form-url" className="block font-semibold text-slate-700 mb-1">
                      Google Form URL *
                    </label>
                    <input
                      id="admin-google-form-url"
                      type="url"
                      required
                      value={jobFormData.application_url}
                      onChange={(e) =>
                        setJobFormData({
                          ...jobFormData,
                          application_url: e.target.value,
                          apply_url: e.target.value,
                        })
                      }
                      placeholder="e.g. https://forms.gle/xyz123 or https://docs.google.com/forms/d/e/.../viewform"
                      className="w-full text-xs p-2.5 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-brand-primary"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">
                      Accepts Google Form share or response URLs (e.g. <code>https://forms.gle/...</code> or <code>https://docs.google.com/forms/...</code>).
                    </p>
                  </div>
                </div>
              )}

              {/* 3. RECRUITER EMAIL */}
              {jobFormData.application_method === 'EMAIL' && (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="admin-recruiter-email" className="block font-semibold text-slate-700 mb-1">
                      Recruiter Email *
                    </label>
                    <input
                      id="admin-recruiter-email"
                      type="email"
                      required
                      value={jobFormData.recruiter_email}
                      onChange={(e) =>
                        setJobFormData({
                          ...jobFormData,
                          recruiter_email: e.target.value,
                          apply_url: e.target.value ? `mailto:${e.target.value.trim()}` : '',
                        })
                      }
                      placeholder="e.g. careers@company.com or hiring@acme.com"
                      className="w-full text-xs p-2.5 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-brand-primary"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">
                      The Apply button will launch the applicant's default mail client addressed to this recruiter with the job title pre-filled in the subject.
                    </p>
                  </div>
                </div>
              )}

              {/* 4. EXTERNAL APPLICATION WEBSITE */}
              {jobFormData.application_method === 'EXTERNAL_URL' && (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="admin-application-url" className="block font-semibold text-slate-700 mb-1">
                      Application URL *
                    </label>
                    <input
                      id="admin-application-url"
                      type="url"
                      required
                      value={jobFormData.application_url}
                      onChange={(e) =>
                        setJobFormData({
                          ...jobFormData,
                          application_url: e.target.value,
                          apply_url: e.target.value,
                        })
                      }
                      placeholder="e.g. https://company.com/careers/software-engineer"
                      className="w-full text-xs p-2.5 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-brand-primary"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">
                      Applicants will be directed to this external application portal in a secure new tab.
                    </p>
                  </div>
                </div>
              )}

              {/* APPLICATION INSTRUCTIONS */}
              <div>
                <label htmlFor="admin-application-instructions" className="block font-semibold text-slate-700 mb-1">
                  Application Instructions <span className="font-normal text-slate-500">(Optional)</span>
                </label>
                <textarea
                  id="admin-application-instructions"
                  rows={2}
                  value={jobFormData.application_instructions}
                  onChange={(e) =>
                    setJobFormData({
                      ...jobFormData,
                      application_instructions: e.target.value,
                    })
                  }
                  placeholder={
                    jobFormData.application_method === 'GOOGLE_FORM'
                      ? "e.g. Submit your resume and academic details through the company's Google Form."
                      : jobFormData.application_method === 'EMAIL'
                      ? "e.g. Mention your graduation year and attach your PDF resume."
                      : jobFormData.application_method === 'EXTERNAL_URL'
                      ? "e.g. Complete the applicant questionnaire on our company portal."
                      : "e.g. Ensure your GitHub repo link and demo are included in your portfolio."
                  }
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-brand-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Application Start Date */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-slate-700">Application Start Date</label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-slate-600 select-none">
                    <input
                      type="checkbox"
                      checked={jobFormData.immediate_start}
                      onChange={(e) =>
                        setJobFormData({
                          ...jobFormData,
                          immediate_start: e.target.checked,
                          application_start_date: e.target.checked
                            ? ''
                            : (jobFormData.application_start_date || new Date().toISOString().split('T')[0]),
                        })
                      }
                      className="w-3.5 h-3.5 text-brand-primary rounded focus:ring-0"
                    />
                    <span>Immediate (Now)</span>
                  </label>
                </div>
                {jobFormData.immediate_start ? (
                  <div className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-500 flex items-center justify-between">
                    <span className="italic">Applications open immediately</span>
                    <button
                      type="button"
                      onClick={() =>
                        setJobFormData({
                          ...jobFormData,
                          immediate_start: false,
                          application_start_date: new Date().toISOString().split('T')[0],
                        })
                      }
                      className="text-brand-primary font-semibold text-[11px] hover:underline"
                    >
                      Set Start Date
                    </button>
                  </div>
                ) : (
                  <div>
                    <input
                      aria-label="Application start date"
                      type="date"
                      value={jobFormData.application_start_date}
                      onChange={(e) =>
                        setJobFormData({
                          ...jobFormData,
                          application_start_date: e.target.value,
                        })
                      }
                      className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-brand-primary"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">Date when applications open for students</p>
                  </div>
                )}
              </div>

              {/* Application Deadline */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-slate-700">Application Deadline (Expiry)</label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-slate-600 select-none">
                    <input
                      type="checkbox"
                      checked={jobFormData.no_deadline}
                      onChange={(e) =>
                        setJobFormData({
                          ...jobFormData,
                          no_deadline: e.target.checked,
                          deadline: e.target.checked ? '' : jobFormData.deadline,
                        })
                      }
                      className="w-3.5 h-3.5 text-brand-primary rounded focus:ring-0"
                    />
                    <span>No Expiry (Rolling)</span>
                  </label>
                </div>
                {jobFormData.no_deadline ? (
                  <div className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-500 flex items-center justify-between">
                    <span className="italic">Rolling basis (No expiry date)</span>
                    <button
                      type="button"
                      onClick={() => setJobFormData({ ...jobFormData, no_deadline: false })}
                      className="text-brand-primary font-semibold text-[11px] hover:underline"
                    >
                      Set Expiry Date
                    </button>
                  </div>
                ) : (
                  <div>
                    <input
                      aria-label="Application deadline"
                      type="date"
                      value={jobFormData.deadline}
                      onChange={(e) => setJobFormData({ ...jobFormData, deadline: e.target.value })}
                      className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-brand-primary"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">Final deadline for submitting applications</p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-6 pt-2">
              <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={jobFormData.is_active}
                  onChange={(e) => setJobFormData({ ...jobFormData, is_active: e.target.checked })}
                  className="w-4 h-4 text-brand-primary rounded"
                />
                <span>Active & Published</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={jobFormData.is_featured}
                  onChange={(e) => setJobFormData({ ...jobFormData, is_featured: e.target.checked })}
                  className="w-4 h-4 text-brand-primary rounded"
                />
                <span>Featured Opportunity</span>
              </label>
            </div>

            <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsJobModalOpen(false)}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={jobFormSubmitting}
                className="px-5 py-2 rounded-xl bg-brand-primary text-white font-bold hover:bg-brand-primary-hover shadow-sm disabled:opacity-50"
              >
                {jobFormSubmitting ? 'Saving Job...' : editingJob ? 'Update Opportunity' : 'Publish Opportunity'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: ADD / EDIT RESUME TEMPLATE (With Clear Field Descriptions & Live Card Preview) */}
      {/* ========================================================================= */}
      {isTemplateModalOpen && (
        <Modal
          isOpen={isTemplateModalOpen}
          onClose={() => {
            setIsTemplateModalOpen(false);
            setEditingTemplate(null);
          }}
          title={editingTemplate ? `Edit Template: ${editingTemplate.name}` : 'Add New Resume Template'}
          size="xl"
        >
          <div className="space-y-4 max-h-[80vh] overflow-y-auto pr-1">
            {templateActionFeedback && (
              <Alert variant={templateActionFeedback.type} className="mb-2">
                {templateActionFeedback.text}
              </Alert>
            )}

            {/* Quick pre-fill toolbar */}
            {!editingTemplate && (
              <div className="p-3 rounded-xl bg-brand-veryLight border border-brand-border flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-brand-text flex items-center gap-1.5">
                  <Lightbulb className="w-3.5 h-3.5 text-brand-primary" />
                  Need a quick start? Click an example to pre-fill:
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handlePreFillSample(1)}
                    className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white border border-brand-border text-brand-primary hover:bg-blue-50 transition"
                  >
                    Template 1
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePreFillSample(2)}
                    className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white border border-brand-border text-brand-primary hover:bg-blue-50 transition"
                  >
                    Template 2
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePreFillSample(3)}
                    className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white border border-brand-border text-brand-primary hover:bg-blue-50 transition"
                  >
                    Template 3
                  </button>
                </div>
              </div>
            )}

            {/* Two-Column Form & Live Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Form Fields */}
              <form onSubmit={handleSaveTemplate} className="lg:col-span-7 space-y-4 text-xs">
                {/* 1. Resume Template File (Direct Upload) - FIRST SECTION */}
                <div className="bg-blue-50/80 p-4 rounded-2xl border-2 border-dashed border-brand-primary/40 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between">
                    <label htmlFor="admin-template-file" className="block font-bold text-slate-900 text-sm flex items-center gap-1.5">
                      <Upload className="w-4 h-4 text-brand-primary" />
                      <span>1. Resume Template File (Upload to Publish)</span>
                    </label>
                    <span className="text-[10px] font-bold text-brand-primary bg-brand-primary/10 px-2.5 py-0.5 rounded-full border border-brand-primary/20">
                      Primary Action
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-600 block leading-relaxed">
                    Select any template file you have (.pdf, .docx, .doc, image). The system will <strong>automatically extract the title, format, and prepare the live preview</strong> so you can publish it in 1 click!
                  </span>

                  {/* Upload action area */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className={`cursor-pointer px-4 py-2.5 rounded-xl font-bold text-xs transition inline-flex items-center gap-2 shadow-sm ${
                      templateFileUploading
                        ? 'bg-slate-300 text-slate-600 cursor-not-allowed'
                        : 'bg-brand-primary hover:bg-blue-700 text-white'
                    }`}>
                      <Upload className={`w-4 h-4 ${templateFileUploading ? 'animate-spin' : ''}`} />
                      <span>{templateFileUploading ? 'Uploading Template...' : 'Choose Template File (.pdf, .docx, .doc)'}</span>
                      <input
                        type="file"
                        accept=".pdf,.docx,.doc,.zip,.tex,.odt,.rtf,.txt,.png,.jpg,.jpeg"
                        onChange={handleTemplateFileUpload}
                        disabled={templateFileUploading}
                        className="hidden"
                      />
                    </label>
                    <span className="text-[11px] text-slate-500">PDF, Word .docx, images up to 25MB</span>
                  </div>

                  {/* Attached File Preview Card */}
                  {templateFormData.download_url && (
                    <div className="p-3 bg-white rounded-xl border border-emerald-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-slate-900 truncate">
                            {templateFormData.uploaded_file_name || 'Resume Template File Attached'}
                          </div>
                          <div className="text-[10px] text-emerald-700 font-semibold flex items-center gap-1 mt-0.5">
                            <Check className="w-3 h-3 text-emerald-600" /> Ready for live candidate download & preview
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleSaveTemplate}
                          className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition"
                        >
                          Publish Now
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setTemplateFormData({
                              ...templateFormData,
                              download_url: '',
                              uploaded_file_name: '',
                            })
                          }
                          className="px-2 py-1.5 text-xs font-semibold text-red-700 hover:text-red-800 hover:bg-red-50 rounded-lg transition"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Fallback or Custom File URL Input */}
                  <div className="pt-1">
                    <span className="text-[10px] text-slate-500 font-medium block mb-1">
                      Or paste an external file download URL (optional):
                    </span>
                    <input
                      id="admin-template-file"
                      type="url"
                      value={templateFormData.download_url}
                      onChange={(e) =>
                        setTemplateFormData({
                          ...templateFormData,
                          download_url: e.target.value,
                          uploaded_file_name: e.target.value ? e.target.value.split('/').pop() : '',
                        })
                      }
                      placeholder="https://example.com/template.docx or template.pdf"
                      className="w-full text-xs p-2.5 border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-1 focus:ring-brand-primary"
                    />
                  </div>
                </div>

                {/* 2. Template Title */}
                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="admin-template-title" className="block font-bold text-slate-800">
                      2. Template Title <span className="text-slate-500 font-normal">(Auto-filled from file name)</span>
                    </label>
                    <span className="text-[10px] text-slate-500">Card headline</span>
                  </div>
                  <input
                    id="admin-template-title"
                    type="text"
                    value={templateFormData.name}
                    onChange={(e) => setTemplateFormData({ ...templateFormData, name: e.target.value })}
                    placeholder="e.g. Modern Developer Resume, Template 1"
                    className="mt-1 w-full text-xs p-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary"
                  />
                </div>

                {/* 3. Category Badge Tag */}
                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="admin-template-badge" className="block font-bold text-slate-800">
                      3. Category Badge <span className="text-slate-500 font-normal">(Auto-selected)</span>
                    </label>
                    <span className="text-[10px] text-slate-500">Pill tag under title</span>
                  </div>
                  <input
                    id="admin-template-badge"
                    type="text"
                    value={templateFormData.badge}
                    onChange={(e) => setTemplateFormData({ ...templateFormData, badge: e.target.value })}
                    placeholder="e.g. Professional"
                    className="mt-1 w-full text-xs p-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary"
                  />

                  {/* Preset Badge Chips */}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-slate-500 font-medium">Suggestions:</span>
                    {['Professional', 'ATS-Friendly', 'Entry-Level', 'Tech / IT', 'Executive', 'Academic', 'Creative'].map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setTemplateFormData({ ...templateFormData, badge: tag })}
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 hover:bg-brand-veryLight hover:text-brand-primary text-slate-600 transition"
                      >
                        +{tag}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 4. Short Description */}
                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="admin-template-description" className="block font-bold text-slate-800">
                      4. Short Description <span className="text-slate-500 font-normal">(Auto-generated or custom)</span>
                    </label>
                    <span className="text-[10px] text-slate-500">Card description</span>
                  </div>
                  <textarea
                    id="admin-template-description"
                    rows={2}
                    value={templateFormData.description}
                    onChange={(e) => setTemplateFormData({ ...templateFormData, description: e.target.value })}
                    placeholder="e.g. Ready-to-use professional resume format for software engineers"
                    className="mt-1 w-full text-xs p-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary"
                  />
                </div>

                {/* 5. Document Mockup Preview Image */}
                <div>
                  <label className="block font-bold text-slate-800">
                    5. Template Preview Mockup (Image Screenshot - Optional)
                  </label>
                  <span className="text-[11px] text-slate-500 mb-1.5 block">
                    Upload an optional screenshot of the resume. If left empty, PDF files display the real document iframe or clean candidate layout automatically.
                  </span>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <label htmlFor="admin-template-screenshot" className="cursor-pointer px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs transition inline-flex items-center gap-1.5 border border-slate-200">
                        <Palette className="w-3.5 h-3.5 text-brand-primary" />
                        <span>Upload Screenshot Image</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleTemplateImageUpload}
                          className="hidden"
                        />
                      </label>
                      <span className="text-slate-500 text-xs">or paste image URL:</span>
                    </div>

                    <input
                      id="admin-template-screenshot"
                      type="url"
                      value={templateFormData.preview_image_url}
                      onChange={(e) => setTemplateFormData({ ...templateFormData, preview_image_url: e.target.value })}
                      placeholder="https://example.com/resume-preview.png"
                      className="w-full text-xs p-2 border border-slate-200 rounded-xl"
                    />

                    {templateFormData.preview_image_url && (
                      <div className="flex items-center gap-2 p-2 bg-slate-50 rounded-lg border border-slate-200">
                        <img
                          src={templateFormData.preview_image_url}
                          alt="Preview"
                          className="w-10 h-10 object-cover rounded border"
                        />
                        <span className="text-[10px] text-slate-500 truncate flex-1">
                          Image attached for preview mockup
                        </span>
                        <button
                          type="button"
                          onClick={() => setTemplateFormData({ ...templateFormData, preview_image_url: '' })}
                          className="text-red-600 hover:text-red-800 text-[10px] font-bold"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* 6. Template Machine Key */}
                <div>
                  <label htmlFor="admin-template-slug" className="block font-bold text-slate-800">
                    6. Machine Key / Slug ID (Optional)
                  </label>
                  <input
                    id="admin-template-slug"
                    type="text"
                    value={templateFormData.id}
                    onChange={(e) => setTemplateFormData({ ...templateFormData, id: e.target.value })}
                    placeholder="e.g. template-1 (auto-generated if empty)"
                    className="mt-1 w-full text-xs p-2 border border-slate-200 rounded-xl font-mono"
                  />
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    Unique identifier used for routing and compiler mapping.
                  </span>
                </div>

                {/* 7. Active Status Toggle */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800 block">Published to Candidates</span>
                    <span className="text-[10px] text-slate-500">
                      When active, this template is immediately visible on the /templates page.
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={templateFormData.is_active}
                      onChange={(e) => setTemplateFormData({ ...templateFormData, is_active: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-primary" />
                  </label>
                </div>

                {/* Form Buttons */}
                <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsTemplateModalOpen(false);
                      setEditingTemplate(null);
                    }}
                    className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={templateFormSubmitting}
                    className="px-6 py-2.5 rounded-xl bg-brand-primary text-white font-bold hover:bg-brand-primaryHover shadow-sm disabled:opacity-50 transition"
                  >
                    {templateFormSubmitting
                      ? 'Saving...'
                      : editingTemplate
                      ? 'Update Template'
                      : 'Publish Template'}
                  </button>
                </div>
              </form>

              {/* Right Column: Live Candidate Card Preview */}
              <div className="lg:col-span-5 bg-slate-50 p-4 rounded-2xl border border-slate-200 lg:sticky lg:top-0 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-brand-primary" />
                    Live Candidate Card Preview
                  </span>
                  <span className="text-[10px] text-slate-500">Updates as you type</span>
                </div>

                {/* Candidate Card Exact Rendering */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-md overflow-hidden flex flex-col justify-between">
                  {/* Top Document Mockup */}
                  <div className="h-60 bg-[#1e232a] relative overflow-hidden flex items-center justify-center p-3 border-b border-slate-200">
                    {templateFormData.preview_image_url ? (
                      <img
                        src={templateFormData.preview_image_url}
                        alt="Preview"
                        className="w-full h-full object-contain rounded shadow"
                      />
                    ) : (
                      <div className="w-full h-full bg-white rounded shadow-md p-3 text-[7px] text-slate-700 overflow-y-auto space-y-1.5 select-none pointer-events-none">
                        <div className="text-center pb-1 border-b border-slate-200">
                          <div className="font-extrabold text-[9px] text-slate-900 tracking-wider">
                            {templateFormData.name ? templateFormData.name.toUpperCase() : 'RESUME TEMPLATE'}
                          </div>
                          <div className="text-[6px] text-slate-500">
                            Mobile: +91 9391033355 | Email: student@example.com
                          </div>
                        </div>

                        <div>
                          <div className="font-bold text-[7px] uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-0.5">
                            PROFILE SUMMARY
                          </div>
                          <div className="text-[6px] text-slate-500 mt-0.5 leading-tight">
                            {templateFormData.description || 'Ready-to-use professional resume format'}
                          </div>
                        </div>

                        <div>
                          <div className="font-bold text-[7px] uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-0.5">
                            EDUCATION
                          </div>
                          <div className="flex justify-between items-center text-[6.5px] text-slate-800 font-semibold mt-0.5">
                            <span>University of Technology</span>
                            <span>CGPA: 8.5/10</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Body Content */}
                  <div className="p-5 space-y-3">
                    <div>
                      <h4 className="font-bold text-lg text-slate-900 tracking-tight">
                        {templateFormData.name || 'Template Name'}
                      </h4>

                      <div className="mt-1.5">
                        <span className="inline-block px-3 py-0.5 rounded-full text-xs font-semibold bg-brand-veryLight text-brand-primary border border-brand-border">
                          {templateFormData.badge || 'Professional'}
                        </span>
                      </div>

                      <p className="mt-2 text-xs text-slate-500 leading-relaxed line-clamp-2">
                        {templateFormData.description || 'Ready-to-use professional resume format'}
                      </p>
                    </div>

                    {/* Action Buttons Mock */}
                    <div className="flex items-center gap-2.5 pt-2">
                      <div className="flex-1 py-2 px-3 rounded-xl bg-brand-primary text-white font-semibold text-xs flex items-center justify-center gap-1 shadow-xs">
                        <Eye className="w-3.5 h-3.5" />
                        <span>View</span>
                      </div>
                      <div className="flex-1 py-2 px-3 rounded-xl border border-brand-primary text-brand-primary font-semibold text-xs flex items-center justify-center gap-1">
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 text-center">
                  This preview mirrors the candidate view on <code>/templates</code>.
                </p>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
