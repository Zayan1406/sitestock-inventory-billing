import { createHash } from 'node:crypto';
import type { Session, SessionStore } from './types.js';

function hashSessionToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

/**
 * In-memory session store indexed strictly by SHA-256 hash of each opaque cookie token.
 * Raw session tokens are never retained in server memory.
 * All sessions are lost when the Node.js process restarts.
 */
export class InMemorySessionStore implements SessionStore {
  private readonly sessions = new Map<string, Session>();

  create(rawToken: string, userId: string, ttlMs: number): Session {
    this.pruneExpired();
    const tokenHash = hashSessionToken(rawToken);
    const now = Date.now();
    const session: Session = {
      id: tokenHash,
      userId,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlMs).toISOString(),
    };
    this.sessions.set(tokenHash, session);
    return session;
  }

  getByToken(rawToken: string): Session | undefined {
    const tokenHash = hashSessionToken(rawToken);
    const session = this.sessions.get(tokenHash);
    if (!session) return undefined;
    if (Date.parse(session.expiresAt) <= Date.now()) {
      this.sessions.delete(tokenHash);
      return undefined;
    }
    return session;
  }

  deleteByToken(rawToken: string): boolean {
    return this.sessions.delete(hashSessionToken(rawToken));
  }

  deleteByUserId(userId: string): number {
    let removed = 0;
    for (const [key, session] of this.sessions.entries()) {
      if (session.userId === userId) {
        this.sessions.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  pruneExpired(): number {
    const now = Date.now();
    let removed = 0;
    for (const [key, session] of this.sessions.entries()) {
      if (Date.parse(session.expiresAt) <= now) {
        this.sessions.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  count(): number {
    this.pruneExpired();
    return this.sessions.size;
  }
}
