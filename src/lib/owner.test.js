import { describe, it, expect } from 'vitest';
import { ownerPolicy } from './owner';

describe('single owner', () => {
  const user = { uid: 'one', email: 'me@example.org' };
  it('uses the UID even if another user has the same email', () => {
    const policy = ownerPolicy('', 'one');
    expect(policy.matches(user)).toBe(true);
    expect(policy.matches({ ...user, uid: 'two' })).toBe(false);
    expect(policy.matches(null)).toBe(false);
  });
  it('preserves case insensitive private email login', () => {
    expect(ownerPolicy(' ME@example.org ').matches(user)).toBe(true);
    expect(ownerPolicy('other@example.org').matches(user)).toBe(false);
  });
  it('fails closed for ambiguous or absent configuration', () => {
    for (const policy of [ownerPolicy(), ownerPolicy(user.email, user.uid)]) {
      expect(policy.error).toBeTruthy();
      expect(policy.matches(user)).toBe(false);
    }
  });
});
