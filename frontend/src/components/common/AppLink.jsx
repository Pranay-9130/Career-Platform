import React from 'react';
import { Link } from 'react-router-dom';
import useInstallApp from '@/hooks/useInstallApp';

// "Get the app" link. When the browser can install the app (Chrome, Edge,
// Samsung Internet), one tap opens the install prompt and the app lands on the
// home screen. Otherwise it opens the install page with steps for that phone.
// Hidden inside the installed app itself.
export default function AppLink({ children, className, ...rest }) {
  const { canPrompt, installed, install } = useInstallApp();
  if (installed) return null;
  if (canPrompt) {
    return (
      <button type="button" onClick={install} className={className} {...rest}>
        {children}
      </button>
    );
  }
  return (
    <Link to="/download-app" className={className} {...rest}>
      {children}
    </Link>
  );
}
