import React, { useRef, useState, useEffect } from 'react';
import { useSlowHint, SLOW_SERVER_MESSAGE } from '@/hooks/useSlowHint';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  CheckCircle2,
  LogOut,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button, Input, Card, Alert } from '@/components/common';
import { getDashboardPath, getInternalPath } from '@/utils/navigation';
import { classifyLoginError } from '@/services/authErrors';
import { dashboardService } from '@/services/dashboardService';
import { adminService } from '@/services/adminService';
import { institutionService } from '@/services/institutionService';
import { landingFor } from '@/utils/campus';
import { warmUpApi } from '@/services/apiWarmup';
import GoogleSignInButton from '@/components/auth/GoogleSignInButton';
import { clearDeletionScheduled, markDeletionCancelled, peekDeletionScheduled } from '@/utils/accountDeletion';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { loginWithCredentials, loginWithGoogle, isAuthenticated, user, logout } = useAuth();

  const [formData, setFormData] = useState({
    email: '',
    password: '',
    rememberMe: true,
  });

  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const showSlowHint = useSlowHint(isSubmitting);
  const [loginError, setLoginError] = useState(null);
  const [deletionNotice] = useState(() => peekDeletionScheduled());
  useEffect(() => {
    if (deletionNotice) clearDeletionScheduled();
  }, [deletionNotice]);
  const notice = location.state?.message || deletionNotice;
  const submissionInFlight = useRef(false);

  const [hasExistingSession, setHasExistingSession] = useState(() => isAuthenticated);

  // Pre-warm backend connection so Render instance & DB pool are ready while user enters credentials
  useEffect(() => {
    warmUpApi();
  }, []);

  const preloadDashboard = (isAdmin) => {
    if (isAdmin) {
      void Promise.allSettled([
        import('@/layouts/AdminLayout'),
        import('@/pages/admin/AdminDashboardPage'),
      ]);
      return;
    }
    void Promise.allSettled([
      import('@/layouts/StudentLayout'),
      import('@/pages/student/DashboardPage'),
    ]);
  };

  const preloadLikelyDashboard = () => {
    const identifier = formData.email.trim();
    if (identifier && !getRequestedPath()) {
      preloadDashboard(!identifier.includes('@'));
    }
  };

  const handleLogout = async () => {
    await logout();
    setHasExistingSession(false);
  };

  const getRequestedPath = () => {
    const from = location.state?.from;
    const statePath = getInternalPath(from);
    const queryPath = getInternalPath(new URLSearchParams(location.search).get('redirect'));
    return statePath || queryPath;
  };

  const getDestination = (account) => {
    const requested = getRequestedPath();
    const isAdmin = account?.role === 'ADMIN';

    if (isAdmin) {
      if (requested && requested.startsWith('/admin')) {
        return requested;
      }
      return '/admin/dashboard';
    }

    if (requested && !requested.startsWith('/admin')) {
      return requested;
    }

    return getDashboardPath(account);
  };

  const redirectPath = getDestination(user);

  // Client-side form validation
  const validate = () => {
    const errs = {};

    if (!formData.email.trim()) {
      errs.email = 'Email address or admin username is required.';
    }

    if (!formData.password) {
      errs.password = 'Password is required.';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    // Clear field-specific error as user types
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: null }));
    }
    if (loginError) {
      setLoginError(null);
    }
  };

  // Placement staff land on their own dashboard. Waits at most 1.5 seconds, then uses the normal page.
  const staffLanding = async (account) => {
    const mine = await Promise.race([
      institutionService.getMine().catch(() => null),
      new Promise((resolve) => { setTimeout(() => resolve(null), 1500); }),
    ]);
    return landingFor(account, mine);
  };

  const finishSignIn = async (response) => {
    if (response.deletion_cancelled) markDeletionCancelled();
    let targetPath = getDestination(response.user);
    const isAdmin = response.user.role === 'ADMIN';
    if (!isAdmin && targetPath === getDashboardPath(response.user)) {
      targetPath = (await staffLanding(response.user)) || targetPath;
    }
    if (targetPath === getDashboardPath(response.user)) {
      preloadDashboard(isAdmin);
      // Start the authenticated read while route chunks load. The API client
      // shares this request with the dashboard or serves its cached result.
      const dashboardData = isAdmin
        ? adminService.getAdminStats()
        : dashboardService.getSummary();
      void dashboardData.catch(() => {});
    }

    navigate(targetPath, { replace: true });
  };

  const handleGoogleCredential = async (credential) => {
    if (submissionInFlight.current) return;
    submissionInFlight.current = true;
    setIsSubmitting(true);
    setLoginError(null);
    try {
      await finishSignIn(await loginWithGoogle(credential));
    } catch (err) {
      setLoginError(classifyLoginError(err));
    } finally {
      submissionInFlight.current = false;
      setIsSubmitting(false);
    }
  };

  const submitCredentials = async () => {
    // Close the same-event-loop gap before React commits isSubmitting.
    if (submissionInFlight.current) return;
    if (!validate()) return;

    submissionInFlight.current = true;
    setIsSubmitting(true);
    setLoginError(null);

    try {
      const loginRequest = loginWithCredentials(
        formData.email.trim(),
        formData.password,
        formData.rememberMe
      );
      preloadLikelyDashboard();
      await finishSignIn(await loginRequest);
    } catch (err) {
      const classified = classifyLoginError(err);
      setLoginError(classified);
    } finally {
      submissionInFlight.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    void submitCredentials();
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 relative overflow-hidden">

      <div className="max-w-md w-full space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <Link to="/" className="inline-block mb-6">
            <picture>
              <source srcSet="/logo.webp" type="image/webp" />
              <img
                src="/logo.png"
                alt="AspirePath"
                width="165"
                height="44"
                decoding="async"
                className="h-11 w-auto object-contain mx-auto"
              />
            </picture>
          </Link>
          <h1 className="text-3xl font-display font-bold text-brand-text tracking-tight">
            Sign in to your account
          </h1>
          <p className="mt-2 text-sm text-brand-muted max-w-sm">
            Access your projects, resume builder, and job application tracker.
          </p>
        </div>

        {/* Login Card */}
        <Card className="p-8 shadow-card border-brand-border bg-white">
          {hasExistingSession && isAuthenticated && !isSubmitting && (
            <div className="mb-6 p-4 rounded-2xl bg-brand-veryLight border border-brand-border text-xs text-brand-text space-y-2.5">
              <div className="flex items-center gap-2 font-semibold text-brand-primary">
                <CheckCircle2 className="w-4 h-4" />
                <span>Active Session Detected</span>
              </div>
              <p className="text-slate-600">
                You are currently signed in as <strong>{user?.email}</strong> ({user?.role}).
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button size="sm" variant="primary" onClick={() => navigate(redirectPath, { replace: true })}>
                  Continue to {redirectPath.includes('admin') ? 'Admin Dashboard' : redirectPath.includes('projects') ? 'Project' : 'Dashboard'}
                </Button>
                <Button size="sm" variant="outline" onClick={handleLogout} leftIcon={LogOut}>
                  Sign Out / Switch Account
                </Button>
              </div>
            </div>
          )}

          {notice && !isAuthenticated && (
            <div className="mb-6 p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-brand-primary shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {loginError && (
            <Alert
              variant="error"
              title={loginError.type === 'INVALID_CREDENTIALS' ? 'Authentication Failed' : 'Unable to Sign In'}
              className="mb-6"
              onClose={() => setLoginError(null)}
            >
              <div className="space-y-3">
                <p>{loginError.message}</p>
                {loginError.retryable && (
                  <button
                    type="button"
                    onClick={() => void submitCredentials()}
                    disabled={isSubmitting}
                    className="font-semibold underline underline-offset-2 disabled:opacity-50"
                  >
                    Try again
                  </button>
                )}
              </div>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {/* Email Input */}
            <div>
              <Input
                label="Email Address or Admin Username"
                id="login-email"
                name="email"
                type="text"
                autoComplete="username"
                placeholder="Your email or admin username"
                value={formData.email}
                onChange={handleChange}
                error={errors.email}
                leftIcon={Mail}
                required
              />
            </div>

            {/* Password Input */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-brand-text"
                  trailingAction
                >
                  Password <span className="text-brand-error ml-1">*</span>
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-brand-primary hover:text-blue-700 hover:underline transition-colors"
                >
                  Forgot password?
                </Link>
              </div>

              <div className="relative">
                <Input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={formData.password}
                  onChange={handleChange}
                  onFocus={preloadLikelyDashboard}
                  error={errors.password}
                  leftIcon={Lock}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-[5px] flex h-8 w-8 items-center justify-center rounded-lg text-brand-muted hover:text-brand-text focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Remember Me */}
            <div className="flex items-center">
              <input
                id="rememberMe"
                name="rememberMe"
                type="checkbox"
                checked={formData.rememberMe}
                onChange={handleChange}
                className="h-4 w-4 text-brand-primary focus:ring-brand-primary border-brand-border rounded cursor-pointer"
              />
              <label
                htmlFor="rememberMe"
                className="ml-2 block text-xs text-brand-muted cursor-pointer select-none"
              >
                Keep me signed in on this device
              </label>
            </div>

            {/* Submit Button */}
            <Button
              type="submit"
              variant="gradient"
              size="lg"
              className="w-full shadow-sm hover:shadow"
              isLoading={isSubmitting}
              rightIcon={ArrowRight}
            >
              {isSubmitting ? 'Signing in...' : 'Sign in'}
            </Button>
            {showSlowHint ? (
              <p role="status" className="text-sm text-slate-600 text-center">
                {SLOW_SERVER_MESSAGE}
              </p>
            ) : null}
          </form>

          <div className="mt-5">
            <GoogleSignInButton onCredential={handleGoogleCredential} disabled={isSubmitting} />
          </div>

        </Card>

        {/* Footer Register Redirect */}
        <p className="text-center text-xs text-brand-muted">
          Don't have an account yet?{' '}
          <Link
            to="/register"
            className="text-brand-primary font-semibold hover:text-blue-700 hover:underline"
          >
            Create an account for free
          </Link>
        </p>
      </div>
    </div>
  );
}
