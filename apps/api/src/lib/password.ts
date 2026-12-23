import argon2 from 'argon2';

/**
 * Hashes plaintext passwords using Argon2id (OWASP recommended parameters).
 * Plaintext passwords are never stored, returned, or logged.
 */
export function hashPassword(plainPassword: string): Promise<string> {
  return argon2.hash(plainPassword, {
    type: argon2.argon2id,
    memoryCost: 65_536,
    timeCost: 3,
    parallelism: 1,
  });
}

/**
 * Constant-time Argon2id verification. Returns false for malformed hashes or mismatches.
 */
export async function verifyPassword(
  passwordHash: string,
  plainPassword: string,
): Promise<boolean> {
  try {
    return await argon2.verify(passwordHash, plainPassword);
  } catch {
    return false;
  }
}

// Lazy cached dummy hash so unknown-email login attempts still perform Argon2id verification
// to reduce timing-based account enumeration.
let dummyHashPromise: Promise<string> | null = null;

export async function consumeDummyPasswordVerify(plainPassword: string): Promise<void> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword('Dummy!TimingGuard99');
  }
  const dummyHash = await dummyHashPromise;
  await verifyPassword(dummyHash, plainPassword);
}
