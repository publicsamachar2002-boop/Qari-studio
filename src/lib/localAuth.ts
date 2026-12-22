/**
 * Privacy-first on-device account store using Web Crypto PBKDF2 with random per-user salt.
 * All credentials and profile records stay strictly inside the user's browser — never sent to a server.
 */

export interface LocalUserProfile {
  id: string;
  name: string;
  email: string;
  createdAt: number;
  acceptedPrivacyAt: number;
}

interface StoredAccount extends LocalUserProfile {
  saltHex: string;
  passwordHashHex: string;
}

const ACCOUNTS_KEY = 'qari_studio_local_accounts_v1';
const SESSION_KEY = 'qari_studio_local_session_v1';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const len = hex.length / 2;
  const buf = new ArrayBuffer(len);
  const out = new Uint8Array(buf);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function hashPassword(password: string, salt: Uint8Array<ArrayBuffer>): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derived));
}

function readAccounts(): StoredAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAccounts(accounts: StoredAccount[]): void {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function toPublicProfile(account: StoredAccount): LocalUserProfile {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    createdAt: account.createdAt,
    acceptedPrivacyAt: account.acceptedPrivacyAt,
  };
}

export function getCurrentUser(): LocalUserProfile | null {
  try {
    const sessionId = localStorage.getItem(SESSION_KEY);
    if (!sessionId) return null;
    const match = readAccounts().find((a) => a.id === sessionId);
    return match ? toPublicProfile(match) : null;
  } catch {
    return null;
  }
}

export async function signUpLocal(
  name: string,
  email: string,
  password: string
): Promise<LocalUserProfile> {
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();

  if (cleanName.length < 2) {
    throw new Error('Please enter your full name.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const accounts = readAccounts();
  if (accounts.some((a) => a.email === cleanEmail)) {
    throw new Error('An account with this email already exists on this device. Please Sign In.');
  }

  const saltBuf = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuf);
  crypto.getRandomValues(salt);
  const passwordHashHex = await hashPassword(password, salt);

  const account: StoredAccount = {
    id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName.slice(0, 60),
    email: cleanEmail.slice(0, 120),
    createdAt: Date.now(),
    acceptedPrivacyAt: Date.now(),
    saltHex: bytesToHex(salt),
    passwordHashHex,
  };

  accounts.push(account);
  writeAccounts(accounts);
  localStorage.setItem(SESSION_KEY, account.id);
  return toPublicProfile(account);
}

export async function signInLocal(
  email: string,
  password: string
): Promise<LocalUserProfile> {
  const cleanEmail = email.trim().toLowerCase();
  const accounts = readAccounts();
  const match = accounts.find((a) => a.email === cleanEmail);
  if (!match) {
    throw new Error('No account found with this email on this device.');
  }

  const computed = await hashPassword(password, hexToBytes(match.saltHex));
  if (computed !== match.passwordHashHex) {
    throw new Error('Incorrect password. Please try again.');
  }

  localStorage.setItem(SESSION_KEY, match.id);
  return toPublicProfile(match);
}

export function signOutLocal(): void {
  localStorage.removeItem(SESSION_KEY);
}

export function deleteAccountLocal(userId: string): void {
  const next = readAccounts().filter((a) => a.id !== userId);
  writeAccounts(next);
  if (localStorage.getItem(SESSION_KEY) === userId) {
    localStorage.removeItem(SESSION_KEY);
  }
}

export function clearAllLocalAuth(): void {
  localStorage.removeItem(ACCOUNTS_KEY);
  localStorage.removeItem(SESSION_KEY);
}
