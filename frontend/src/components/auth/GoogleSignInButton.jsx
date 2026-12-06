import React, { useEffect, useRef, useState } from 'react';
import { authService } from '@/services/authService';
import {
  fetchGoogleClientId,
  googleButtonWidth,
  loadGoogleScript,
  readCachedClientId,
  rememberClientId,
} from '@/utils/googleSignIn';

/**
 * "Sign in with Google" button from Google Identity Services.
 * Renders nothing when the server has no Google client ID or the script cannot load.
 * onCredential receives Google's ID token, which the page sends to /auth/google.
 */
export default function GoogleSignInButton({ onCredential, text = 'signin_with', disabled = false, children = null }) {
  const holderRef = useRef(null);
  const callbackRef = useRef(onCredential);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    callbackRef.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const cached = readCachedClientId();
        const fresh = fetchGoogleClientId(authService.getAuthConfig).then((id) => {
          rememberClientId(id);
          return id;
        });
        const clientId = cached || (await fresh);
        if (!clientId || !active) return;
        const gsi = await loadGoogleScript();
        if (!active || !holderRef.current) return;
        gsi.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response?.credential) callbackRef.current?.(response.credential);
          },
          ux_mode: 'popup',
          context: text === 'signup_with' ? 'signup' : 'signin',
        });
        gsi.renderButton(holderRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'rectangular',
          text,
          logo_alignment: 'center',
          width: googleButtonWidth(holderRef.current.offsetWidth),
        });
        setReady(true);
      } catch {
        // Google sign-in is optional; email and password still work.
      }
    })();
    return () => {
      active = false;
    };
  }, [text]);

  return (
    // Kept in the layout while loading (not display:none) so the button can measure its width.
    <div className={ready ? 'space-y-4' : 'invisible h-0 overflow-hidden'} aria-hidden={!ready}>
      <div className="flex items-center gap-3 text-xs text-brand-muted">
        <span className="h-px flex-1 bg-brand-border" />
        or
        <span className="h-px flex-1 bg-brand-border" />
      </div>
      <div
        ref={holderRef}
        className={`flex justify-center min-h-[44px] ${disabled ? 'pointer-events-none opacity-60' : ''}`}
      />
      {children}
    </div>
  );
}
