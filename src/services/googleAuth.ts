import {
  browserLocalPersistence,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { auth } from './firebaseClient';

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'] as const;

// Keep the Firebase Google user session signed in across page reloads and browser restarts.
setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore persistence errors in restricted iframe/private contexts
});

function buildGoogleProvider(options?: {
  loginHint?: string;
  forceSelectAccount?: boolean;
}): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }
  const customParams: Record<string, string> = {};
  if (options?.forceSelectAccount) {
    customParams.prompt = 'select_account';
  }
  const hint = options?.loginHint?.trim() || auth.currentUser?.email?.trim();
  if (hint && !options?.forceSelectAccount) {
    customParams.login_hint = hint;
  }
  if (Object.keys(customParams).length > 0) {
    provider.setCustomParameters(customParams);
  }
  return provider;
}

// Flag indicating an active popup sign-in flow.
let isSigningIn = false;
// Track whether Firebase Auth has resolved its initial state check.
let firebaseAuthResolved = false;
// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage).
let cachedAccessToken: string | null = null;

export interface GoogleAuthSession {
  user: User;
  accessToken: string;
}

export interface GoogleAuthCallbacks {
  /** Called whenever Firebase Auth resolves or changes a signed-in Google account (even across reloads). */
  onUserChanged?: (user: User | null, hasSheetToken: boolean) => void;
  /** Called when both Firebase user and an active in-memory Sheets access token are ready. */
  onAuthSuccess?: (user: User, token: string) => void;
  /** Called when no active in-memory Sheets access token is available. */
  onAuthFailure?: () => void;
}

export const initGoogleAuth = (
  onAuthSuccessOrCallbacks?: ((user: User, token: string) => void) | GoogleAuthCallbacks,
  onAuthFailure?: () => void
) => {
  const callbacks: GoogleAuthCallbacks =
    typeof onAuthSuccessOrCallbacks === 'function'
      ? { onAuthSuccess: onAuthSuccessOrCallbacks, onAuthFailure }
      : onAuthSuccessOrCallbacks || {};

  return onAuthStateChanged(auth, (user: User | null) => {
    firebaseAuthResolved = true;
    if (user) {
      callbacks.onUserChanged?.(user, Boolean(cachedAccessToken));
      if (cachedAccessToken) {
        callbacks.onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        callbacks.onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      callbacks.onUserChanged?.(null, false);
      callbacks.onAuthFailure?.();
    }
  });
};

export const googleSignIn = async (options?: {
  loginHint?: string;
  forceSelectAccount?: boolean;
}): Promise<GoogleAuthSession> => {
  try {
    isSigningIn = true;
    await setPersistence(auth, browserLocalPersistence).catch(() => undefined);
    const provider = buildGoogleProvider(options);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google access permission. Please try again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google sign-in popup was closed before completing.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Popup was blocked by the browser. Please allow popups and try again.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        'This domain is not yet authorized in Firebase Console -> Authentication -> Settings -> Authorized domains.'
      );
    }
    throw error instanceof Error ? error : new Error('Google sign-in failed. Please try again.');
  } finally {
    isSigningIn = false;
  }
};

export const getGoogleAccessToken = (): string | null => cachedAccessToken;

export const getGoogleUser = (): User | null => auth.currentUser;

export const isFirebaseAuthReady = (): boolean => firebaseAuthResolved;

export const clearGoogleAccessToken = (): void => {
  cachedAccessToken = null;
};

export const googleLogout = async (): Promise<void> => {
  cachedAccessToken = null;
  await auth.signOut();
};
