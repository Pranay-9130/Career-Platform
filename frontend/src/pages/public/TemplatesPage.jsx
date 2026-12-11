import React, { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Eye,
  Download,
  ArrowRight,
  CheckCircle,
  FileText,
  X,
  ExternalLink,
  ShieldAlert,
  Maximize2,
  Minimize2,
  Plus,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import api from '../../services/api';
import { resumeService } from '../../services/resumeService';
import { useAuth } from '../../context/AuthContext';
import SEO from '@/components/common/SEO';
import { getSoftwareApplicationSchema, getBreadcrumbListSchema } from '@/utils/seoSchemas';
import { IMAGE_ZOOM, filterByCategory, nextZoom, templateCategories } from '@/utils/templateCatalog';
const PdfViewer = lazy(() => import('@/components/common/PdfViewer'));

const getSampleResumePayload = (templateId = 'template-1') => ({
  title: 'ATS Professional Resume',
  template_id: templateId,
  personal_info: {
    full_name: 'Alex Taylor',
    headline: 'Software Engineer',
    email: 'alex.taylor@example.org',
    phone: '+1 (555) 019-2834',
    location: 'Metropolis, NY',
    github: 'github.com/alextaylor',
    linkedin: 'linkedin.com/in/alextaylor',
  },
  summary:
    'Proactive software engineer skilled in building scalable web platforms, REST APIs, and responsive web user interfaces. Passionate about clean code, automated testing, and agile team workflows.',
  education: [
    {
      institution: 'State Technology University',
      degree: 'B.S. in Computer Science',
      end_date: '2024',
      gpa: '3.8 / 4.0',
      highlights: 'Data Structures, Database Systems, Web Technologies',
    },
  ],
  experience: [
    {
      role: 'Software Developer Intern',
      company: 'Tech Solutions Inc',
      start_date: 'Jan 2024',
      end_date: 'Jul 2024',
      location: 'Metropolis',
      bullets: [
        'Contributed to development of internal admin portal using React and Python REST services.',
        'Optimized database queries reducing search response latency by 32%.',
        'Participated in sprint reviews and automated integration tests.',
      ],
    },
  ],
  projects: [
    {
      name: 'Career & Hiring Platform',
      tech_stack: 'React, Tailwind CSS, Python, SQLite',
      link: 'github.com/alextaylor/hiring-platform',
      bullets: [
        'Built student portfolio and resume templates supporting instant vector PDF generation.',
        'Implemented role-based admin moderation and real-time job application tracking.',
      ],
    },
  ],
  skills: ['Python', 'JavaScript', 'React', 'HTML/CSS', 'MySQL', 'Git', 'Docker'],
  certifications: [
    { name: 'Full Stack Web Development', issuer: 'Coursera', date: '2023' },
  ],
});

export default function TemplatesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [previewTemplate, setPreviewTemplate] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [previewBlob, setPreviewBlob] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [isFullscreenModal, setIsFullscreenModal] = useState(false);
  const [category, setCategory] = useState('All');
  const [imageZoom, setImageZoom] = useState(IMAGE_ZOOM.initial);
  const categories = templateCategories(templates);
  const visibleTemplates = filterByCategory(templates, category);

  // In-memory cache for downloaded template blobs to avoid re-downloading
  const templateBlobCacheRef = useRef({});

  // Fetch or retrieve cached blob for preview when a template is selected
  useEffect(() => {
    let active = true;

    async function loadPdfBlob() {
      if (!previewTemplate) {
        setPreviewBlob(null);
        setPreviewError(false);
        setPreviewLoading(false);
        return;
      }

      // 1. Check in-memory cache first to avoid redundant downloads
      if (templateBlobCacheRef.current[previewTemplate.id]) {
        setPreviewBlob(templateBlobCacheRef.current[previewTemplate.id]);
        setPreviewLoading(false);
        setPreviewError(false);
        return;
      }

      try {
        setPreviewLoading(true);
        setPreviewError(false);

        const isDownloadablePdf =
          previewTemplate.download_url &&
          (previewTemplate.download_url.toLowerCase().includes('.pdf') ||
            previewTemplate.uploaded_file_name?.toLowerCase().endsWith('.pdf') ||
            previewTemplate.file_type === '.pdf');

        let blob;
        if (isDownloadablePdf) {
          const rawEndpoint = previewTemplate.download_url || '';
          const endpoint = rawEndpoint.startsWith('/api/') ? rawEndpoint.slice(4) : rawEndpoint;
          const response = await api.get(endpoint, {
            responseType: 'blob',
          });
          blob = new Blob([response.data], { type: 'application/pdf' });
        } else {
          // Dynamic vector PDF generation for built-in or custom templates
          blob = await resumeService.previewPdf(getSampleResumePayload(previewTemplate.id));
        }

        templateBlobCacheRef.current[previewTemplate.id] = blob;
        if (active) {
          setPreviewBlob(blob);
        }
      } catch (err) {
        console.error('Failed to load PDF preview blob:', err);
        if (active) {
          setPreviewError(true);
        }
      } finally {
        if (active) {
          setPreviewLoading(false);
        }
      }
    }

    loadPdfBlob();

    return () => {
      active = false;
    };
  }, [previewTemplate]);

  // Handle Escape key to cleanly dismiss preview modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && previewTemplate) {
        setPreviewTemplate(null);
        setIsFullscreenModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewTemplate]);

  useEffect(() => {
    async function loadTemplates() {
      try {
        const data = await resumeService.getTemplates();
        const excludedIds = new Set([
          'classic-tech',
          'modern-minimal',
          'research-academic',
          'compact-dense',
          'template-1',
          'template-2',
          'template-3',
        ]);
        const activeList = Array.isArray(data)
          ? data.filter(
              (t) =>
                t.is_active !== false &&
                !excludedIds.has((t.id || '').toLowerCase())
            )
          : [];
        setTemplates(activeList);
      } catch (err) {
        console.error('Failed to load templates:', err);
        setTemplates([]);
      } finally {
        setLoading(false);
      }
    }
    loadTemplates();
  }, []);

  const handleUseTemplate = (templateId) => {
    navigate('/ats-analyzer');
  };

  // kind 'word' downloads the editable .docx when the template has one; otherwise the main file.
  const handleDownloadTemplate = async (template, kind = 'pdf') => {
    const isWord = kind === 'word' && Boolean(template.docx_download_url);
    const fileUrl = isWord ? template.docx_download_url : template.download_url;
    const busyId = isWord ? `${template.id}:word` : template.id;
    if (fileUrl && fileUrl.trim()) {
      try {
        setDownloadingId(busyId);

        // 1. If blob is already cached from preview, download immediately with 0 extra network calls
        let blob = templateBlobCacheRef.current[busyId];
        if (!blob) {
          const rawEndpoint = fileUrl || '';
          const endpoint = rawEndpoint.startsWith('/api/') ? rawEndpoint.slice(4) : rawEndpoint;
          const response = await api.get(
            endpoint.includes('?') ? `${endpoint}&download=1` : `${endpoint}?download=1`,
            { responseType: 'blob' }
          );
          blob = new Blob([response.data], {
            type: response.headers?.['content-type'] || 'application/pdf',
          });
          templateBlobCacheRef.current[busyId] = blob;
        }

        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = isWord
          ? `${template.id || 'resume-template'}.docx`
          : template.uploaded_file_name || `${template.name || 'resume-template'}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
        return;
      } catch (err) {
        console.error('Blob download failed, using link fallback:', err);
        let downloadLink = fileUrl;
        if (downloadLink.startsWith('/api/')) {
          downloadLink = `${downloadLink}${downloadLink.includes('?') ? '&' : '?'}download=1`;
        }
        window.open(downloadLink, '_blank');
        return;
      } finally {
        setDownloadingId(null);
      }
    }

    try {
      setDownloadingId(template.id);
      const payload = getSampleResumePayload(template.id || 'template-1');
      payload.title = `${template.name || 'Sample'} Resume`;

      const blob = await resumeService.previewPdf(payload);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${template.name || 'Resume'}_Template.pdf`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to download resume template:', err);
      alert('Could not download sample PDF. Please try again.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-brand-bg py-10 px-4 sm:px-6 lg:px-8">
      <SEO
        title="Resume Templates"
        description="Choose from our professionally designed templates to create your perfect resume."
        canonical="/templates"
        schema={[
          getSoftwareApplicationSchema(
            'Resume Templates',
            'Professional resume templates for students and developers.',
            '/templates'
          ),
          getBreadcrumbListSchema([
            { name: 'Home', path: '/' },
            { name: 'Resume Templates', path: '/templates' },
          ]),
        ]}
      />

      <div className="max-w-7xl mx-auto space-y-8">
        {/* Page header (UX revamp) */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight font-display">
              Resume Templates
            </h1>
            <p className="text-sm sm:text-base text-slate-600 mt-2">
              Download a clean, ATS-friendly resume format and fill it in.
            </p>
          </div>
          <Link
            to="/ats-analyzer"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-button text-sm font-semibold text-brand-primary border border-brand-border bg-white hover:border-brand-primary shrink-0 self-start sm:self-end"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>Check my resume score</span>
          </Link>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="space-y-3" aria-busy="true" aria-label="Loading templates">
            <p className="text-sm text-slate-600">Loading templates. The first load can take up to 30 seconds while the server starts.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((n) => (
                <div key={n} className="bg-white rounded-card border border-slate-200 p-5 space-y-3 animate-pulse">
                  <div className="h-56 bg-slate-100 rounded-xl" />
                  <div className="h-4 bg-slate-200 rounded w-1/2" />
                  <div className="h-3 bg-slate-100 rounded w-3/4" />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Empty State */}
        {!loading && templates.length === 0 && (
          <div className="py-16 text-center bg-white rounded-3xl border border-dashed border-brand-border p-8 space-y-4 max-w-2xl mx-auto shadow-sm">
            <div className="w-14 h-14 bg-brand-veryLight text-brand-primary rounded-2xl flex items-center justify-center mx-auto shadow-inner">
              <FileText className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-800">No templates yet</h3>
              <p className="text-xs sm:text-sm text-brand-muted mt-1 max-w-md mx-auto">
                Templates added and published from the Admin Portal will appear here.
              </p>
            </div>
            {user?.role === 'ADMIN' && (
              <div className="pt-2">
                <Link
                  to="/admin/templates"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-primary hover:bg-blue-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Go to Admin Portal to Add Templates
                </Link>
              </div>
            )}
          </div>
        )}

        {!loading && categories.length > 2 && (
          <div role="group" aria-label="Filter templates by category" className="mb-6 flex flex-wrap gap-2">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
                className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold transition-colors ${
                  category === c
                    ? 'bg-brand-primary border-brand-primary text-white'
                    : 'bg-white border-brand-border text-slate-700 hover:border-brand-primary/50'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        )}

        {/* Templates Grid matching brand website colors */}
        {!loading && templates.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
            {visibleTemplates.map((tpl, index) => (
              <div
                key={tpl.id || index}
                className="group bg-white rounded-2xl border border-brand-border shadow-xs hover:shadow-lg hover:border-brand-primary/40 transition-all duration-200 overflow-hidden flex flex-col justify-between"
              >
                {/* Document Mockup Preview Container */}
                <div className="h-72 sm:h-80 bg-[#1e232a] relative overflow-hidden flex items-center justify-center p-3.5 border-b border-brand-border">
                  {tpl.preview_image_url ? (
                    <img
                      src={tpl.preview_image_url}
                      alt={tpl.name}
                      className="w-full h-full object-contain rounded shadow"
                    />
                  ) : (
                    <div className="w-full h-full bg-white rounded shadow-md p-3.5 text-[8px] text-slate-700 overflow-y-auto space-y-2 select-none pointer-events-none">
                      {/* Resume Header */}
                      <div className="text-center pb-1.5 border-b border-slate-300">
                        <div className="font-extrabold text-[10px] text-slate-900 tracking-wider">
                          {index === 0
                            ? 'ALEX TAYLOR'
                            : index === 1
                            ? 'JORDAN SMITH'
                            : 'SAMPLE CANDIDATE'}
                        </div>
                        <div className="text-[6.5px] text-slate-500 mt-0.5">
                          Phone: +1 (555) 019-2834 | Email: candidate@example.org
                        </div>
                        <div className="text-[6.5px] text-brand-primary mt-0.5">
                          LinkedIn: linkedin.com/in/sample-candidate | GitHub: github.com/sample-candidate
                        </div>
                      </div>

                      {/* Profile Summary */}
                      <div>
                        <div className="font-bold text-[7.5px] uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-0.5">
                          PROFILE SUMMARY
                        </div>
                        <div className="text-[6.5px] text-slate-500 mt-0.5 leading-tight">
                          Dedicated engineering graduate with hands-on experience in full stack software development and clean system design.
                        </div>
                      </div>

                      {/* Education */}
                      <div>
                        <div className="font-bold text-[7.5px] uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-0.5">
                          EDUCATION
                        </div>
                        <div className="flex justify-between items-center text-[7px] text-slate-800 font-semibold mt-0.5">
                          <span>State Technology University</span>
                          <span>CGPA: 8.5 / 10</span>
                        </div>
                        <div className="text-[6.5px] text-slate-500">
                          B.Tech in Computer Science and Engineering (2024)
                        </div>
                      </div>

                      {/* Technical Skills */}
                      <div>
                        <div className="font-bold text-[7.5px] uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-0.5">
                          TECHNICAL SKILLS
                        </div>
                        <div className="text-[6.5px] text-slate-600 space-y-0.5 mt-0.5">
                          <div>
                            <span className="font-semibold text-slate-800">• Frontend:</span> HTML, CSS, JavaScript, React.js
                          </div>
                          <div>
                            <span className="font-semibold text-slate-800">• Backend:</span> Python, Node.js, Express
                          </div>
                          <div>
                            <span className="font-semibold text-slate-800">• Databases:</span> MySQL, MongoDB
                          </div>
                        </div>
                      </div>

                      {/* Work Experience */}
                      <div>
                        <div className="font-bold text-[7.5px] uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-0.5">
                          WORK EXPERIENCE
                        </div>
                        <div className="flex justify-between items-center text-[7px] text-slate-800 font-semibold mt-0.5">
                          <span>Software Developer Intern</span>
                          <span className="text-slate-500 text-[6.5px]">Jan - Jul 2024</span>
                        </div>
                        <div className="text-[6.5px] text-slate-500">
                          • Contributed to development of server APIs that have been deployed to production.
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Card Content Details */}
                <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between space-y-4">
                  <div>
                    {/* Title */}
                    <h3 className="font-bold text-lg text-slate-900 tracking-tight group-hover:text-brand-primary transition-colors">
                      {tpl.name || `Template ${index + 1}`}
                    </h3>

                    {/* Category Badge matching website color */}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-brand-veryLight text-brand-primary border border-brand-border">
                        {tpl.badge || 'Professional'}
                      </span>
                      {tpl.docx_download_url && (
                        <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-50 text-slate-700 border border-slate-200">
                          PDF and Word
                        </span>
                      )}
                      {tpl.download_url && !tpl.docx_download_url && (
                        <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {tpl.download_url.toLowerCase().includes('.docx')
                            ? 'DOCX'
                            : tpl.download_url.toLowerCase().includes('.pdf')
                            ? 'PDF'
                            : tpl.download_url.toLowerCase().includes('.zip')
                            ? 'ZIP'
                            : 'Template File'}
                        </span>
                      )}
                    </div>

                    {/* Description */}
                    <p className="mt-3 text-xs sm:text-sm text-brand-muted leading-relaxed line-clamp-2">
                      {tpl.description || 'Ready-to-use professional resume format'}
                    </p>
                  </div>

                  {/* Actions Row matching website theme */}
                  <div className="flex items-center gap-3 pt-3 border-t border-slate-100">
                    {/* ViewFull Button */}
                    <button
                      type="button"
                      onClick={() => setPreviewTemplate(tpl)}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-brand-primary hover:bg-blue-700 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm transition-colors"
                    >
                      <Eye className="w-4 h-4" />
                      <span>ViewFull</span>
                    </button>

                    {/* Download Button */}
                    <button
                      type="button"
                      onClick={() => handleDownloadTemplate(tpl)}
                      disabled={downloadingId === tpl.id}
                      className="flex-1 py-2.5 px-4 rounded-xl border border-brand-primary text-brand-primary hover:bg-brand-veryLight font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      <Download className={`w-4 h-4 ${downloadingId === tpl.id ? 'animate-bounce' : ''}`} />
                      <span>{downloadingId === tpl.id ? 'Downloading...' : tpl.docx_download_url ? 'PDF' : 'Download'}</span>
                    </button>

                    {tpl.docx_download_url && (
                      <button
                        type="button"
                        onClick={() => handleDownloadTemplate(tpl, 'word')}
                        disabled={downloadingId === `${tpl.id}:word`}
                        aria-label={`Download ${tpl.name || 'template'} as Word`}
                        className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <Download className="w-4 h-4" />
                        <span>{downloadingId === `${tpl.id}:word` ? 'Downloading...' : 'Word'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ViewFull Live Preview Modal */}
        {previewTemplate && (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setPreviewTemplate(null);
                setIsFullscreenModal(false);
              }
            }}
          >
            <div
              className={`bg-white rounded-3xl w-full border border-brand-border shadow-2xl overflow-hidden my-auto flex flex-col transition-all duration-200 ${
                isFullscreenModal
                  ? 'fixed inset-0 z-50 rounded-none my-0 max-w-none h-full'
                  : 'max-w-5xl max-h-[92vh]'
              }`}
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-brand-border bg-brand-veryLight shrink-0">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-white text-brand-primary shadow-xs border border-brand-border">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                      {previewTemplate.name || 'Template Preview'}
                    </h3>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-brand-primary border border-brand-border">
                        {previewTemplate.badge || 'Professional'}
                      </span>
                      <span className="text-xs text-brand-muted hidden sm:inline">
                        {previewTemplate.description || 'Ready-to-use professional resume format'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsFullscreenModal(!isFullscreenModal)}
                    className="p-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors flex items-center gap-1.5"
                    title={isFullscreenModal ? 'Exit Fullscreen' : 'Open Fullscreen'}
                  >
                    {isFullscreenModal ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                    <span className="hidden sm:inline">
                      {isFullscreenModal ? 'Exit Fullscreen' : 'Open Fullscreen'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate(previewTemplate)}
                    disabled={downloadingId === previewTemplate.id}
                    className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-primary hover:bg-blue-700 text-white text-xs font-bold transition-colors shadow-xs"
                  >
                    <Download className={`w-3.5 h-3.5 ${downloadingId === previewTemplate.id ? 'animate-bounce' : ''}`} />
                    <span>Download</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPreviewTemplate(null);
                      setIsFullscreenModal(false);
                      setImageZoom(IMAGE_ZOOM.initial);
                    }}
                    className="p-2 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-200 transition-colors"
                    aria-label="Close Preview"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Modal Body: PdfViewer or Image */}
              <div className="flex-1 bg-[#181c22] overflow-hidden flex flex-col min-h-[420px]">
                {previewTemplate.preview_image_url ? (
                  <>
                    <div className="flex items-center justify-center gap-2 py-2 border-b border-white/10">
                      <button
                        type="button"
                        onClick={() => setImageZoom((z) => nextZoom(z, -1))}
                        disabled={imageZoom <= IMAGE_ZOOM.min}
                        aria-label="Zoom out"
                        className="p-1.5 rounded-lg text-white/80 hover:bg-white/10 disabled:opacity-40"
                      >
                        <ZoomOut className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setImageZoom(IMAGE_ZOOM.initial)}
                        className="min-w-[3.5rem] text-xs font-semibold text-white/90"
                        aria-label="Reset zoom"
                      >
                        {Math.round(imageZoom * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={() => setImageZoom((z) => nextZoom(z, 1))}
                        disabled={imageZoom >= IMAGE_ZOOM.max}
                        aria-label="Zoom in"
                        className="p-1.5 rounded-lg text-white/80 hover:bg-white/10 disabled:opacity-40"
                      >
                        <ZoomIn className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="p-4 sm:p-6 overflow-auto flex-1">
                      <img
                        src={previewTemplate.preview_image_url}
                        alt={previewTemplate.name}
                        style={{ width: `${imageZoom * 100}%`, maxWidth: imageZoom > 1 ? 'none' : '42rem' }}
                        className="mx-auto rounded shadow-xl object-contain bg-white"
                      />
                    </div>
                  </>
                ) : (
                  <Suspense fallback={<p role="status" className="m-auto p-4 text-sm text-white">Loading PDF viewer…</p>}>
                    <PdfViewer
                      pdfData={previewBlob}
                      fileName={
                        previewTemplate.uploaded_file_name ||
                        `${previewTemplate.name || 'resume-template'}.pdf`
                      }
                      title={previewTemplate.name}
                      onDownload={() => handleDownloadTemplate(previewTemplate)}
                      isFullscreen={isFullscreenModal}
                      onToggleFullscreen={(val) => setIsFullscreenModal(val)}
                      onClose={() => {
                        setPreviewTemplate(null);
                        setIsFullscreenModal(false);
                      }}
                      className="h-full border-0 rounded-none"
                    />
                  </Suspense>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3 bg-brand-veryLight border-t border-brand-border flex flex-wrap justify-between items-center gap-3 shrink-0">
                <span className="text-xs text-brand-muted">
                  Ready-to-use template optimized for applicant tracking systems.
                </span>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewTemplate(null);
                      setIsFullscreenModal(false);
                    }}
                    className="px-4 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition-colors shadow-xs"
                  >
                    Close Preview
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate(previewTemplate)}
                    disabled={downloadingId === previewTemplate.id}
                    className="px-4 py-1.5 rounded-xl text-xs font-bold text-white bg-brand-primary hover:bg-blue-700 shadow-xs transition-colors inline-flex items-center gap-1.5"
                  >
                    <Download
                      className={`w-3.5 h-3.5 ${
                        downloadingId === previewTemplate.id ? 'animate-bounce' : ''
                      }`}
                    />
                    <span>
                      {downloadingId === previewTemplate.id
                        ? 'Downloading...'
                        : 'Download Template'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
