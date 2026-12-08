import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

const CIPHER_PREFIX = 'v1';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function deriveKey(masterSecret: string): Buffer {
  return createHash('sha256').update(masterSecret).digest();
}

export function encryptSecret(plaintext: string, masterSecret: string): string {
  const key = deriveKey(masterSecret);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${CIPHER_PREFIX}:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecret(payload: string, masterSecret: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== CIPHER_PREFIX) {
    throw new Error('Formato de secreto cifrado inválido');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = deriveKey(masterSecret);
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const encrypted = Buffer.from(dataB64, 'base64url');
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

export interface SignedOAuthStatePayload {
  tenantId: string;
  productId: string;
  nonce: string;
  exp: number;
}

export function signOAuthState(
  payload: Omit<SignedOAuthStatePayload, 'nonce' | 'exp'>,
  masterSecret: string,
  ttlSeconds = 900,
): string {
  const full: SignedOAuthStatePayload = {
    ...payload,
    nonce: randomBytes(12).toString('base64url'),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = createHmac('sha256', deriveKey(masterSecret)).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyOAuthState(
  state: string,
  masterSecret: string,
): SignedOAuthStatePayload | null {
  const parts = state.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = createHmac('sha256', deriveKey(masterSecret))
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SignedOAuthStatePayload;
    if (
      !parsed?.tenantId ||
      !parsed?.productId ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
