import React from 'react';
import { Navigate } from 'react-router-dom';

/**
 * The Resume Builder is switched off until it is rebuilt.
 * /features/resume-builder already redirects to /templates in App.jsx; this keeps the
 * component safe if it is ever mounted directly.
 */
export default function PublicResumeBuilderPage() {
  return <Navigate to="/templates" replace />;
}
