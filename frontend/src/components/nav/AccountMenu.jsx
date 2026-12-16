import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown, ExternalLink, Globe, GraduationCap, LogOut, Shield, User } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { initials } from '@/constants/navigation';

const itemClass =
  'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:bg-slate-100';

/** Account menu for the workspace and admin top bars. Shows only real details. */
export default function AccountMenu({ admin = false }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const buttonRef = useRef(null);
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (event) => {
      if (ref.current && !ref.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => setOpen(false);
  const signOut = async () => {
    close();
    await logout();
    navigate('/login', { replace: true });
  };

  const name = user?.full_name || '';
  const isAdmin = user?.role === 'ADMIN';
  const subtitle = admin ? 'Admin' : user?.headline || '';

  return (
    <div className="relative" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Account menu"
        className="flex items-center gap-2 rounded-xl p-1 pr-2 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
      >
        <span className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ${admin ? 'bg-brand-primary text-white' : 'bg-brand-primary text-white'}`}>
          {initials(name) || <User className="h-4 w-4" aria-hidden="true" />}
        </span>
        {name && <span className="hidden max-w-[140px] truncate text-sm font-medium text-slate-800 lg:block">{name}</span>}
        <ChevronDown className="hidden h-4 w-4 text-slate-400 sm:block" aria-hidden="true" />
      </button>

      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-brand-border bg-white p-1.5 shadow-modal">
          <div className="px-3 py-2.5">
            {name && <p className="truncate text-sm font-semibold text-slate-900">{name}</p>}
            <p className="truncate text-xs text-slate-500">{user?.email}</p>
            {subtitle && <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>}
          </div>
          <div className="my-1 border-t border-slate-100" />
          {admin ? (
            <Link to="/dashboard" onClick={close} className={itemClass} role="menuitem">
              <GraduationCap className="h-4 w-4 text-slate-400" aria-hidden="true" /> Student workspace
            </Link>
          ) : (
            <>
              <Link to="/profile" onClick={close} className={itemClass} role="menuitem">
                <User className="h-4 w-4 text-slate-400" aria-hidden="true" /> Profile
              </Link>
              {user?.username && (
                <Link to={`/u/${user.username}`} target="_blank" rel="noopener noreferrer" onClick={close} className={itemClass} role="menuitem">
                  <ExternalLink className="h-4 w-4 text-slate-400" aria-hidden="true" /> My public profile
                  <span className="sr-only">(opens in a new tab)</span>
                </Link>
              )}
              {isAdmin && (
                <Link to="/admin/dashboard" onClick={close} className={itemClass} role="menuitem">
                  <Shield className="h-4 w-4 text-slate-400" aria-hidden="true" /> Admin console
                </Link>
              )}
            </>
          )}
          <Link to="/" onClick={close} className={itemClass} role="menuitem">
            <Globe className="h-4 w-4 text-slate-400" aria-hidden="true" /> Visit the website
          </Link>
          <div className="my-1 border-t border-slate-100" />
          <button type="button" onClick={signOut} className={`${itemClass} w-full text-left text-red-600 hover:bg-red-50 hover:text-red-700`} role="menuitem">
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}
