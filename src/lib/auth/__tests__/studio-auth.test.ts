import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSessionToken, isStudioAuthenticated, verifyPasscode } from '../studio';

let cookieValue: string | undefined;

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => (cookieValue !== undefined ? { value: cookieValue } : undefined),
  }),
}));

describe('studio auth helpers', () => {
  beforeEach(() => {
    cookieValue = undefined;
    delete process.env.STUDIO_SECRET;
  });

  it('verifies passcodes safely using timing-safe comparison', () => {
    expect(verifyPasscode('abhijit-trips-dev')).toBe(true);
    expect(verifyPasscode('wrong-pass')).toBe(false);
    expect(verifyPasscode('short')).toBe(false);
  });

  it('validates HTTP-only session cookies', async () => {
    expect(await isStudioAuthenticated()).toBe(false);

    cookieValue = 'invalid-token';
    expect(await isStudioAuthenticated()).toBe(false);

    cookieValue = createSessionToken('abhijit-trips-dev');
    expect(await isStudioAuthenticated()).toBe(true);
  });
});
