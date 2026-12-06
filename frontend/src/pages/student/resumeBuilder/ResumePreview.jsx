import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TEMPLATES, buildBlocks, resolveTemplate } from '@/utils/resumeDocument';

// US Letter at 96 CSS px per inch, the same page the PDF export uses.
const PAGE_W = 816;
const PAGE_H = 1056;

function fontStack(serif) {
  return serif ? '"Times New Roman", Times, serif' : 'Arial, Helvetica, sans-serif';
}

function Block({ block, t, first }) {
  const size = t.bodySize;
  const body = { fontSize: `${size}pt`, lineHeight: t.leading, color: '#111827' };
  const muted = { color: t.muted };
  const headerAlign = { textAlign: t.align };

  switch (block.kind) {
    case 'name':
      return (
        <h1 style={{ ...headerAlign, fontSize: `${t.nameSize}pt`, lineHeight: 1.2, fontWeight: 700, color: '#111827' }}>
          {block.text}
        </h1>
      );
    case 'headline':
      return <p style={{ ...headerAlign, ...muted, fontSize: `${size + 1}pt`, lineHeight: 1.3, marginTop: '2pt' }}>{block.text}</p>;
    case 'contact':
      return (
        <p style={{ ...headerAlign, ...muted, fontSize: `${size - 0.5}pt`, lineHeight: 1.35, marginTop: '3pt', overflowWrap: 'anywhere' }}>
          {block.text}
        </p>
      );
    case 'heading':
      return (
        <h2
          style={{
            marginTop: `${first ? t.sectionGap * 0.8 : t.sectionGap}pt`,
            marginBottom: '4pt',
            paddingBottom: '2pt',
            borderBottom: `0.8pt solid ${t.rule}`,
            fontSize: `${t.headingSize}pt`,
            lineHeight: 1.25,
            fontWeight: 700,
            color: t.accent,
            textTransform: 'uppercase',
          }}
        >
          {block.text}
        </h2>
      );
    case 'entry':
      return (
        <div style={{ marginTop: `${t.entryGap * 0.5}pt` }}>
          <p style={body}>
            <strong>{block.title}</strong>
            {block.subtitle ? `, ${block.subtitle}` : ''}
          </p>
          {block.meta ? (
            <p style={{ ...body, ...muted, fontStyle: 'italic', fontSize: `${size - 0.5}pt` }}>{block.meta}</p>
          ) : null}
        </div>
      );
    case 'bullet':
      return (
        <p style={{ ...body, position: 'relative', paddingLeft: '12pt', marginTop: '1pt' }}>
          <span aria-hidden="true" style={{ position: 'absolute', left: '2pt' }}>
            •
          </span>
          {block.text}
        </p>
      );
    case 'skills':
      return (
        <p style={{ ...body, marginTop: '1pt' }}>
          {block.label ? <strong>{block.label}: </strong> : null}
          {block.text}
        </p>
      );
    default:
      return <p style={{ ...body, marginTop: '1pt', whiteSpace: 'pre-wrap' }}>{block.text}</p>;
  }
}

/**
 * Live preview of the resume on a Letter page, scaled to fit its container.
 * Dashed lines show roughly where the PDF will break onto a new page.
 */
export default function ResumePreview({ resume, className = '' }) {
  const wrapRef = useRef(null);
  const contentRef = useRef(null);
  const [scale, setScale] = useState(0.6);
  const [height, setHeight] = useState(PAGE_H);

  const templateId = resolveTemplate(resume.template_id);
  const t = TEMPLATES[templateId];
  const blocks = useMemo(() => buildBlocks(resume), [resume]);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const content = contentRef.current;
    if (!wrap || !content || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => {
      setScale(Math.min(1, wrap.clientWidth / PAGE_W));
      // Content height plus top and bottom margins, measured on the unscaled page.
      setHeight(content.offsetHeight + t.margin * 96 * 2);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    ro.observe(content);
    return () => ro.disconnect();
  }, [t.margin]);

  const pages = Math.max(1, Math.ceil(height / PAGE_H - 0.001));
  let headingSeen = false;

  return (
    <div ref={wrapRef} className={`w-full ${className}`}>
      <div style={{ height: pages * PAGE_H * scale }} className="relative">
        <div
          style={{ width: PAGE_W, transform: `scale(${scale})`, transformOrigin: 'top left' }}
          className="absolute left-0 top-0"
        >
          <div
            data-testid="resume-page"
            style={{
              minHeight: pages * PAGE_H,
              padding: `${t.margin}in`,
              fontFamily: fontStack(t.serif),
              color: '#111827',
              boxSizing: 'border-box',
              overflowWrap: 'break-word',
            }}
            className="bg-white shadow-sm ring-1 ring-slate-200"
          >
            <div ref={contentRef}>
            {blocks.length === 0 ? (
              <p style={{ fontSize: '11pt', color: '#94A3B8', textAlign: 'center', marginTop: '2in' }}>
                Your resume will appear here as you fill in the form.
              </p>
            ) : (
              blocks.map((block, i) => {
                const first = block.kind === 'heading' && !headingSeen;
                if (block.kind === 'heading') headingSeen = true;
                // eslint-disable-next-line react/no-array-index-key
                return <Block key={i} block={block} t={t} first={first} />;
              })
            )}
            </div>
          </div>
          {Array.from({ length: pages - 1 }, (_, i) => (
            <div
              key={i}
              aria-hidden="true"
              style={{ top: (i + 1) * PAGE_H }}
              className="absolute left-0 right-0 border-t border-dashed border-slate-300"
            >
              <span className="absolute right-2 -top-3 bg-white px-1.5 text-[11px] text-slate-500">Page {i + 2}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
