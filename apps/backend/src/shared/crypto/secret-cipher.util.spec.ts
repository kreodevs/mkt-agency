import {
  decryptSecret,
  encryptSecret,
  signOAuthState,
  verifyOAuthState,
} from './secret-cipher.util';

describe('secret-cipher.util', () => {
  const masterSecret = 'test-master-secret-key-12345';

  it('encrypts and decrypts secrets round-trip with AES-256-GCM', () => {
    const token = 'IGAA-test-long-lived-access-token-xyz';
    const encrypted = encryptSecret(token, masterSecret);

    expect(encrypted).not.toContain(token);
    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(decryptSecret(encrypted, masterSecret)).toBe(token);
  });

  it('fails decryption with a different master secret', () => {
    const encrypted = encryptSecret('secret-value', masterSecret);
    expect(() => decryptSecret(encrypted, 'wrong-secret')).toThrow();
  });

  it('signs and verifies OAuth state with tenantId and productId', () => {
    const state = signOAuthState(
      { tenantId: 'tenant-1', productId: 'product-1' },
      masterSecret,
      300,
    );
    const verified = verifyOAuthState(state, masterSecret);

    expect(verified).not.toBeNull();
    expect(verified?.tenantId).toBe('tenant-1');
    expect(verified?.productId).toBe('product-1');
  });

  it('rejects tampered or expired OAuth state', () => {
    const state = signOAuthState(
      { tenantId: 'tenant-1', productId: 'product-1' },
      masterSecret,
      300,
    );
    expect(verifyOAuthState(`${state}tampered`, masterSecret)).toBeNull();

    const expired = signOAuthState(
      { tenantId: 'tenant-1', productId: 'product-1' },
      masterSecret,
      -10,
    );
    expect(verifyOAuthState(expired, masterSecret)).toBeNull();
  });
});
