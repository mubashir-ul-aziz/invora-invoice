import { signInOutcomeMessage } from '@/components/account/accountMessages';
import { InMemoryUserIdentityRepository } from '@/data/identity/InMemoryUserIdentityRepository';
import { AccountOwnershipError, IdentityService } from '@/data/identity/IdentityService';

import { dataOwnerSub, differentAccountMessage, isAccountSwitch, isBusinessReadOnly, maskEmail } from '../accountAccess';
import type { GoogleProfile, UserIdentity } from '../types';

const A: GoogleProfile = { sub: 'sub-a', email: 'alice@example.com', name: 'Alice', photoUrl: null };
const B: GoogleProfile = { sub: 'sub-b', email: 'bob@example.com', name: 'Bob', photoUrl: null };

describe('data ownership rules', () => {
  const guest: UserIdentity = {
    localUserId: 'l',
    googleUserId: null,
    email: null,
    displayName: null,
    authProvider: 'local',
    accountType: 'guest',
    createdAt: 1,
    updatedAt: 1,
  };

  it('unclaimed (guest who never signed in) has no owner, so any account may claim it', () => {
    expect(dataOwnerSub(guest)).toBeNull();
    expect(isAccountSwitch(guest, 'anyone')).toBe(false);
  });

  it('the stored account is the owner; only a different sub is a switch', () => {
    const owned = { ...guest, googleUserId: 'sub-a' };
    expect(dataOwnerSub(owned)).toBe('sub-a');
    expect(isAccountSwitch(owned, 'sub-a')).toBe(false);
    expect(isAccountSwitch(owned, 'sub-b')).toBe(true);
  });

  it('masks emails and rejects anything that is not one', () => {
    expect(maskEmail('alice@example.com')).toBe('a••••@example.com');
    expect(maskEmail('  x@y.io ')).toBe('x••••@y.io');
    expect(maskEmail('a@')).toBeNull();
    expect(maskEmail('@example.com')).toBeNull();
    expect(maskEmail('no-at-sign')).toBeNull();
    expect(maskEmail(null)).toBeNull();
  });

  it('the refusal message names the owner when known and says nothing was changed', () => {
    expect(differentAccountMessage('a••••@example.com')).toContain('a••••@example.com');
    expect(differentAccountMessage(null)).toContain('another Google account');
    expect(differentAccountMessage(null)).toContain('Nothing was changed');
  });

  it('the sign-in toast for a refused account is an error with that message', () => {
    expect(signInOutcomeMessage({ status: 'different_account', ownerEmailHint: 'a••••@example.com' })).toEqual({
      type: 'error',
      title: 'Different Google account',
      message: differentAccountMessage('a••••@example.com'),
    });
  });
});

describe('IdentityService — owner backstop', () => {
  function makeService() {
    const repository = new InMemoryUserIdentityRepository();
    return { repository, service: new IdentityService(repository, () => 'local-1', () => 1_000) };
  }

  it('records the masked owner email at sign-in and keeps it, and the owner, after sign-out', async () => {
    const { service } = makeService();

    await service.linkGoogleAccount(A);
    const after = await service.unlinkGoogleAccount();

    expect(after).toMatchObject({ googleUserId: 'sub-a', ownerEmailHint: 'a••••@example.com', email: null, displayName: null });
    expect(isBusinessReadOnly(after)).toBe(true);
  });

  it('refuses to link a different account and writes nothing', async () => {
    const { service, repository } = makeService();
    await service.linkGoogleAccount(A);
    await service.unlinkGoogleAccount();
    const before = await repository.read();

    await expect(service.linkGoogleAccount(B)).rejects.toBeInstanceOf(AccountOwnershipError);

    expect(await repository.read()).toEqual(before);
  });

  it('re-linking the owner works and refreshes the profile', async () => {
    const { service } = makeService();
    await service.linkGoogleAccount(A);
    await service.unlinkGoogleAccount();

    const again = await service.linkGoogleAccount({ ...A, name: 'Alice Smith' });

    expect(again).toMatchObject({ googleUserId: 'sub-a', accountType: 'registered', displayName: 'Alice Smith' });
  });
});
