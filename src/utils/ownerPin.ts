const OWNER_PIN_STORAGE_KEY = 'shajahan_pos_owner_pin_hash_v1';
const PIN_SALT = 'shajahan-mini-super-store-jathigram-owner-v1';

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const bytes = Array.from(new Uint8Array(hashBuffer));
    return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic fallback hash when Web Crypto subtle API is unavailable (non-secure origin)
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function hashOwnerPin(rawPin: string): Promise<string> {
  return sha256Hex(`${PIN_SALT}:${rawPin.trim()}`);
}

export function isOwnerPinConfigured(): boolean {
  try {
    const stored = localStorage.getItem(OWNER_PIN_STORAGE_KEY);
    return Boolean(stored && stored.length >= 16);
  } catch {
    return false;
  }
}

export async function saveOwnerPin(rawPin: string): Promise<void> {
  const cleaned = rawPin.trim();
  if (cleaned.length < 4) {
    throw new Error('Owner PIN / Password must be at least 4 characters.');
  }
  const hashed = await hashOwnerPin(cleaned);
  localStorage.setItem(OWNER_PIN_STORAGE_KEY, hashed);
}

export async function verifyOwnerPin(rawPin: string): Promise<boolean> {
  try {
    const stored = localStorage.getItem(OWNER_PIN_STORAGE_KEY);
    if (!stored) return false;
    const candidate = await hashOwnerPin(rawPin);
    return candidate === stored;
  } catch {
    return false;
  }
}

export function clearOwnerPin(): void {
  try {
    localStorage.removeItem(OWNER_PIN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
