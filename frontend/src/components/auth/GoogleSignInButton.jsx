import React, { useEffect, useRef, useState } from 'react';
import Skeleton from '@/components/common/Skeleton';
import { authService } from '@/services/authService';
import {
  fetchGoogleClientId,
  googleButtonWidth,
  initialClientId,
  loadGoogleScript,
  rememberClientId,
  startGoogleButton,
} from '@/utils/googleSignIn';

const fetchClientId = () =>
  fetchGoogleClientId(authService.getAuthConfig).then((id) => {
    rememberClientId(id);
    return id;
  });

/**
 * "Sign in with Google" button from Google Identity Services.
 * When the client ID is already known (remembered or built in), the divider and a
 * placeholder show at once, so the button never pops in late or shifts the form.
 * Renders nothing when there is no client ID or Google's script cannot load.
 * onCredential receives Google's ID token, which the page sends to /auth/google.
 */
export default function GoogleSignInButton({ onCredential, text = 'signin_with', disabled = false, children = null }) {
  const holderRef = useRef(null);
  const callbackRef = useRef(onCredential);
  const [knownId] = useState(initialClientId);
  // hidden: no button expected yet; loading: placeholder in its place; ready: drawn.
  const [status, setStatus] = useState(knownId ? 'loading' : 'hidden');

  useEffect(() => {
    callbackRef.current = onCredential;
  }, [onCredential]);

  useEffect(
    () =>
      startGoogleButton({
        knownId,
        fetchClientId,
        loadScript: loadGoogleScript,
        draw: (gsi, clientId) => {
          const holder = holderRef.current;
          gsi.initialize({
            client_id: clientId,
            callback: (response) => {
              if (response?.credential) callbackRef.current?.(response.credential);
            },
            ux_mode: 'popup',
            context: text === 'signup_with' ? 'signup' : 'signin',
          });
          holder.replaceChildren();
          gsi.renderButton(holder, {
            type: 'standard',
            theme: 'outline',
            size: 'large',
            shape: 'rectangular',
            text,
            logo_alignment: 'center',
            width: googleButtonWidth(holder.offsetWidth),
          });
          setStatus('ready');
        },
        onLoading: () => setStatus('loading'),
        onUnavailable: () => setStatus('hidden'),
      }),
    [knownId, text],
  );

  return (
    // Kept in the layout while hidden (not display:none) so the button can measure its width.
    <div className={status === 'hidden' ? 'invisible h-0 overflow-hidden' : 'space-y-4'} aria-hidden={status !== 'ready'}>
      <div className="flex items-center gap-3 text-xs text-brand-muted">
        <span className="h-px flex-1 bg-brand-border" />
        or
        <span className="h-px flex-1 bg-brand-border" />
      </div>
      <div className="relative">
        <div
          ref={holderRef}
          className={`flex justify-center min-h-[44px] ${disabled ? 'pointer-events-none opacity-60' : ''}`}
        />
        {status === 'loading' ? (
          <div className="absolute inset-0 flex justify-center">
            <Skeleton className="h-full w-full max-w-[400px]" rounded="rounded" />
          </div>
        ) : null}
      </div>
      {children}
    </div>
  );
}
