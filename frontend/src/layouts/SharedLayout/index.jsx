import React from 'react';
import { useAuth } from '@/context/AuthContext';
import PageSkeleton from '@/components/common/PageSkeleton';
import StudentLayout from '../StudentLayout';
import PublicLayout from '../PublicLayout';

/**
 * Pages visitors can open too (jobs, projects, templates, the survival kit).
 * Signed-in people get the workspace around them, so the sidebar never
 * disappears; visitors keep the public website layout and its SEO.
 */
export default function SharedLayout() {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <PageSkeleton padded />;
  return isAuthenticated ? <StudentLayout /> : <PublicLayout />;
}
