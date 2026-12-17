import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Linkedin, Instagram, Mail } from 'lucide-react';
import { AppLink } from '@/components/common';

function FooterLink({ to, children }) {
  return (
    <li>
      <Link to={to} className="text-sm text-slate-600 hover:text-brand-primary focus:outline-none focus-visible:underline">
        {children}
      </Link>
    </li>
  );
}

function FooterColumn({ title, children }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <ul className="mt-3 space-y-2">{children}</ul>
    </div>
  );
}

export default function PublicFooter() {
  const currentYear = new Date().getFullYear();
  const [logoError, setLogoError] = useState(false);

  return (
    <footer className="bg-white border-t border-slate-200 text-slate-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
          {/* Brand */}
          <div className="col-span-2 md:col-span-1 space-y-3">
            <Link to="/" className="inline-flex items-center" aria-label="AspirePath Home">
              {!logoError ? (
                <picture>
                  <source srcSet="/logo.webp" type="image/webp" />
                  <img
                    src="/logo.png"
                    alt="AspirePath"
                    width="150"
                    height="40"
                    loading="lazy"
                    onError={() => setLogoError(true)}
                    className="h-10 w-auto object-contain"
                  />
                </picture>
              ) : (
                <span className="font-display font-extrabold text-xl tracking-tight text-slate-900">
                  Aspire<span className="text-brand-primary">Path</span>
                </span>
              )}
            </Link>
            <p className="text-sm text-slate-600 max-w-xs">From your first project to your first job.</p>
            <div className="flex items-center gap-2 pt-1">
              <a
                href="https://www.linkedin.com/company/aspirepath-career-platform/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="AspirePath on LinkedIn"
                className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:text-brand-primary hover:border-brand-light"
              >
                <Linkedin className="w-4 h-4" aria-hidden="true" />
              </a>
              <a
                href="https://www.instagram.com/aspirepath.official/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="AspirePath on Instagram"
                className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:text-brand-primary hover:border-brand-light"
              >
                <Instagram className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
            <a
              href="mailto:aspirepath.team@gmail.com"
              className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-brand-primary"
            >
              <Mail className="w-4 h-4 text-brand-primary" aria-hidden="true" />
              aspirepath.team@gmail.com
            </a>
          </div>

          <FooterColumn title="Tools">
            <FooterLink to="/career-discovery">Career Discovery</FooterLink>
            <FooterLink to="/features/skill-intelligence">Skill Intelligence</FooterLink>
            <FooterLink to="/features/ats-analyzer">ATS Resume Analyzer</FooterLink>
            <FooterLink to="/features/placement-preparation">Placement Preparation</FooterLink>
            <FooterLink to="/features/college-survival-kit">College Survival Kit</FooterLink>
          </FooterColumn>

          <FooterColumn title="Explore">
            <FooterLink to="/projects">Projects</FooterLink>
            <FooterLink to="/jobs">Jobs and internships</FooterLink>
            <FooterLink to="/templates">Resume Templates</FooterLink>
            <FooterLink to="/submission-guidelines">Project submission rules</FooterLink>
            <li>
              <AppLink className="text-sm text-slate-600 hover:text-brand-primary focus:outline-none focus-visible:underline">
                Get the app
              </AppLink>
            </li>
          </FooterColumn>

          <FooterColumn title="Company">
            <FooterLink to="/about">About</FooterLink>
            <FooterLink to="/contact">Contact</FooterLink>
            <FooterLink to="/contact">For placement cells</FooterLink>
            <FooterLink to="/privacy">Privacy policy</FooterLink>
            <FooterLink to="/terms">Terms of service</FooterLink>
          </FooterColumn>
        </div>
      </div>

      <div className="border-t border-slate-200 py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:justify-between gap-1 text-xs text-slate-500">
          <p>© {currentYear} AspirePath. Built for students.</p>
          <p>
            Upgraded by{' '}
            <a
              href="https://sampeer-studio.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-600 hover:text-brand-primary underline-offset-2 hover:underline"
            >
              SAMPeer Studio
            </a>
            {' · '}
            <a
              href="https://www.instagram.com/sampeer.studio/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="SAMPeer Studio on Instagram"
              className="hover:text-brand-primary underline-offset-2 hover:underline"
            >
              Instagram
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
