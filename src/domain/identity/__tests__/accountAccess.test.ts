import { isAccountSwitch, isBusinessReadOnly, isSignedIn } from '../accountAccess';
import type { UserIdentity } from '../types';

const base: UserIdentity = {
  localUserId: 'local-1',
  googleUserId: null,
  email: null,
  displayName: null,
  authProvider: 'local',
  accountType: 'guest',
  createdAt: 1,
  updatedAt: 1,
};
const signedIn: UserIdentity = {
  ...base,
  googleUserId: 'sub-a',
  email: 'a@example.com',
  displayName: 'A',
  authProvider: 'google',
  accountType: 'registered',
};
const signedOutAfterUse: UserIdentity = { ...base, googleUserId: 'sub-a' };

describe('account access rules', () => {
  it('a guest who never signed in is not signed in and NOT read-only (normal guest/Free experience)', () => {
    expect(isSignedIn(base)).toBe(false);
    expect(isBusinessReadOnly(base)).toBe(false);
    expect(isBusinessReadOnly(null)).toBe(false);
  });

  it('a signed-in Google account can write', () => {
    expect(isSignedIn(signedIn)).toBe(true);
    expect(isBusinessReadOnly(signedIn)).toBe(false);
  });

  it('signed out after an account was used = read-only', () => {
    expect(isSignedIn(signedOutAfterUse)).toBe(false);
    expect(isBusinessReadOnly(signedOutAfterUse)).toBe(true);
  });

  it('flags only a *different* Google account as a switch', () => {
    expect(isAccountSwitch(base, 'sub-a')).toBe(false);
    expect(isAccountSwitch(signedOutAfterUse, 'sub-a')).toBe(false);
    expect(isAccountSwitch(signedOutAfterUse, 'sub-b')).toBe(true);
  });
});
