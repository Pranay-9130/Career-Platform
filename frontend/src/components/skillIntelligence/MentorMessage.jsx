import React from 'react';
import { mentorBlocks } from '@/utils/mentorFormat';

function Inline({ parts }) {
  return parts.map((part, i) => (part.bold
    ? <strong key={i} className="font-semibold text-slate-900">{part.text}</strong>
    : <React.Fragment key={i}>{part.text}</React.Fragment>));
}

/** A mentor reply with bold text and bullet lists, rendered as React elements (never raw HTML). */
export default function MentorMessage({ text }) {
  return (
    <div className="space-y-2 break-words">
      {mentorBlocks(text).map((block, i) => (block.type === 'list' ? (
        <ul key={i} className="space-y-1.5">
          {block.items.map((parts, j) => (
            <li key={j} className="flex gap-2">
              <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-primary" />
              <span><Inline parts={parts} /></span>
            </li>
          ))}
        </ul>
      ) : (
        <p key={i}><Inline parts={block.parts} /></p>
      )))}
    </div>
  );
}
