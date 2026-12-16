const SESSION_PIN_HASH_KEY = 'apt_session_pin_hash';
const SESSION_UNLOCKED_KEY = 'apt_session_unlocked';

export async function hashAdminPin(email: string, pin: string): Promise<string> {
  const input = `apt-v1:${email.trim().toLowerCase()}:${pin.trim()}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash if SubtleCrypto is unavailable
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export function hasSessionPin(): boolean {
  try {
    return Boolean(sessionStorage.getItem(SESSION_PIN_HASH_KEY));
  } catch {
    return false;
  }
}

export function isSessionUnlocked(): boolean {
  try {
    return (
      Boolean(sessionStorage.getItem(SESSION_PIN_HASH_KEY)) &&
      sessionStorage.getItem(SESSION_UNLOCKED_KEY) === '1'
    );
  } catch {
    return false;
  }
}

export async function setSessionPinAndUnlock(email: string, pin: string): Promise<void> {
  const digest = await hashAdminPin(email, pin);
  try {
    sessionStorage.setItem(SESSION_PIN_HASH_KEY, digest);
    sessionStorage.setItem(SESSION_UNLOCKED_KEY, '1');
  } catch {
    // Ignore storage quota errors
  }
}

export async function verifySessionPin(email: string, pin: string): Promise<boolean> {
  try {
    const stored = sessionStorage.getItem(SESSION_PIN_HASH_KEY);
    if (!stored) return false;
    const digest = await hashAdminPin(email, pin);
    if (digest === stored) {
      sessionStorage.setItem(SESSION_UNLOCKED_KEY, '1');
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function lockSession(): void {
  try {
    sessionStorage.removeItem(SESSION_UNLOCKED_KEY);
  } catch {
    // Ignore
  }
}

export function clearSessionAuth(): void {
  try {
    sessionStorage.removeItem(SESSION_UNLOCKED_KEY);
    sessionStorage.removeItem(SESSION_PIN_HASH_KEY);
  } catch {
    // Ignore
  }
}
