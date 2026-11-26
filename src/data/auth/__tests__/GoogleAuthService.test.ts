import { GoogleAuthService } from '../GoogleAuthService';

const mockGoogleSignin = {
  configure: jest.fn(),
  hasPlayServices: jest.fn(async () => true),
  signIn: jest.fn(),
  signOut: jest.fn(async () => null),
};

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: mockGoogleSignin,
  statusCodes: { SIGN_IN_CANCELLED: '12501', IN_PROGRESS: 'IN_PROGRESS', PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE' },
  isErrorWithCode: (error: unknown) => !!error && typeof (error as { code?: unknown }).code === 'string',
  isSuccessResponse: (response: { type: string }) => response.type === 'success',
}));

const native = () => true;
const SUB = '109876543210987654321';

function base64Url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const idTokenFor = (sub: string) => `${base64Url({ alg: 'RS256' })}.${base64Url({ sub, email: 'x@example.com' })}.signature`;

function success(overrides: Partial<{ id: string; idToken: string | null; name: string | null }> = {}) {
  return {
    type: 'success',
    data: {
      user: {
        id: overrides.id ?? SUB,
        name: overrides.name === undefined ? 'Business Owner' : overrides.name,
        email: 'owner@example.com',
        photo: null,
        givenName: 'Business',
        familyName: 'Owner',
      },
      scopes: [],
      idToken: overrides.idToken === undefined ? idTokenFor(SUB) : overrides.idToken,
      serverAuthCode: null,
    },
  };
}

// Node lacks `Buffer` types in this project; declare the little we use.
declare const Buffer: { from(value: string): { toString(encoding: string): string } };

describe('GoogleAuthService (native Google Sign-In)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the Google sub, email and name — the identity is the sub, never the email', async () => {
    mockGoogleSignin.signIn.mockResolvedValueOnce(success());
    const auth = new GoogleAuthService({ webClientId: 'web.apps.googleusercontent.com' }, 'android', native);

    const result = await auth.signIn();

    expect(result).toEqual({
      status: 'success',
      profile: { sub: SUB, email: 'owner@example.com', name: 'Business Owner', photoUrl: null },
    });
    expect(mockGoogleSignin.configure).toHaveBeenCalledWith(
      expect.objectContaining({ webClientId: 'web.apps.googleusercontent.com', offlineAccess: false }),
    );
    expect(mockGoogleSignin.hasPlayServices).toHaveBeenCalled();
  });

  it('cancelled account chooser = cancelled', async () => {
    mockGoogleSignin.signIn.mockResolvedValueOnce({ type: 'cancelled', data: null });
    const auth = new GoogleAuthService({ webClientId: 'web' }, 'android', native);
    expect(await auth.signIn()).toEqual({ status: 'cancelled' });
  });

  it('SIGN_IN_CANCELLED error code = cancelled', async () => {
    mockGoogleSignin.signIn.mockRejectedValueOnce(Object.assign(new Error('cancelled'), { code: '12501' }));
    const auth = new GoogleAuthService({ webClientId: 'web' }, 'android', native);
    expect(await auth.signIn()).toEqual({ status: 'cancelled' });
  });

  it.each([
    ['7', 'network'],
    ['10', 'not_configured'],
    ['PLAY_SERVICES_NOT_AVAILABLE', 'play_services'],
    ['IN_PROGRESS', 'in_progress'],
    ['8', 'unknown'],
  ])('maps error code %s to %s, never throwing', async (code, reason) => {
    mockGoogleSignin.signIn.mockRejectedValueOnce(Object.assign(new Error('boom'), { code }));
    const auth = new GoogleAuthService({ webClientId: 'web' }, 'android', native);
    await expect(auth.signIn()).resolves.toMatchObject({ status: 'failed', reason });
  });

  it('rejects a sign-in whose ID token belongs to a different account', async () => {
    mockGoogleSignin.signIn.mockResolvedValueOnce(success({ idToken: idTokenFor('999') }));
    const auth = new GoogleAuthService({ webClientId: 'web' }, 'android', native);
    await expect(auth.signIn()).resolves.toMatchObject({ status: 'failed', reason: 'invalid_account' });
  });

  it('rejects an empty account id', async () => {
    mockGoogleSignin.signIn.mockResolvedValueOnce(success({ id: '', idToken: null }));
    const auth = new GoogleAuthService({ webClientId: 'web' }, 'android', native);
    await expect(auth.signIn()).resolves.toMatchObject({ status: 'failed', reason: 'invalid_account' });
  });

  it('without a web client ID: not available, and signIn explains instead of opening anything', async () => {
    const auth = new GoogleAuthService({ webClientId: undefined }, 'android', native);
    expect(auth.isAvailable()).toBe(false);
    await expect(auth.signIn()).resolves.toMatchObject({ status: 'failed', reason: 'not_configured' });
    expect(mockGoogleSignin.signIn).not.toHaveBeenCalled();
  });

  it('on web: not available (the guest experience keeps working)', async () => {
    const auth = new GoogleAuthService({ webClientId: 'web' }, 'web', native);
    expect(auth.isAvailable()).toBe(false);
    await expect(auth.signIn()).resolves.toMatchObject({ status: 'failed', reason: 'not_configured' });
  });

  it('in a build without the native module: not available, never requires the package (no LogBox crash)', async () => {
    const auth = new GoogleAuthService({ webClientId: 'web' }, 'android', () => false);
    expect(auth.isAvailable()).toBe(false);
    await expect(auth.signIn()).resolves.toMatchObject({ status: 'failed', reason: 'not_configured' });
    expect(mockGoogleSignin.configure).not.toHaveBeenCalled();
  });

  it('signOut ends the native session and never throws', async () => {
    mockGoogleSignin.signOut.mockRejectedValueOnce(new Error('native failure'));
    const auth = new GoogleAuthService({ webClientId: 'web' }, 'android', native);
    await expect(auth.signOut()).resolves.toBeUndefined();
    expect(mockGoogleSignin.signOut).toHaveBeenCalled();
  });
});
