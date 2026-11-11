import {
  DRIVE_APPDATA_SCOPE,
  ExpoGoogleDriveBackupService,
  MULTIPART_MAX_BYTES,
  SignInCancelledError,
  type DriveRuntime,
  type DriveTokenResult,
  type StoredTokens,
} from '../ExpoGoogleDriveBackupService';
import { DriveUnavailableError, NotSignedInError, OfflineError } from '../GoogleDriveBackupService';

type Handler = (url: string, init: RequestInit) => FakeResponse;

interface FakeResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  text: () => Promise<string>;
  headers: { get: (name: string) => string | null };
}

function respond(status: number, body: unknown = {}, headers: Record<string, string> = {}): FakeResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
  };
}

function oauthError(code: string): Error {
  return Object.assign(new Error(code), { code, params: { error: code } });
}

const SCOPE = `openid email ${DRIVE_APPDATA_SCOPE}`;

function makeRuntime(opts: { tokens?: StoredTokens | null; now?: number } = {}) {
  let stored: string | null = opts.tokens ? JSON.stringify(opts.tokens) : null;
  let now = opts.now ?? 1_000_000;
  const requests: { url: string; init: RequestInit }[] = [];
  let handler: Handler = () => respond(200, {});

  const runtime: DriveRuntime & {
    refresh: jest.Mock<Promise<DriveTokenResult>, [string, string]>;
    authorize: jest.Mock<Promise<DriveTokenResult>, [string, string, string[]]>;
    revoke: jest.Mock<Promise<void>, [string, string]>;
  } = {
    getClientId: () => 'client-123.apps.googleusercontent.com',
    getRedirectUri: () => 'com.metriqo.invoice:/oauth2redirect',
    readTokens: async () => stored,
    writeTokens: async (raw) => {
      stored = raw;
    },
    deleteTokens: async () => {
      stored = null;
    },
    authorize: jest.fn<Promise<DriveTokenResult>, [string, string, string[]]>(async () => ({ accessToken: 'new-access', refreshToken: 'new-refresh', expiresIn: 3600, scope: SCOPE })),
    refresh: jest.fn<Promise<DriveTokenResult>, [string, string]>(async () => ({ accessToken: 'refreshed-access', refreshToken: null, expiresIn: 3600, scope: SCOPE })),
    revoke: jest.fn<Promise<void>, [string, string]>(async () => undefined),
    isOffline: async () => false,
    fetch: async (url, init) => {
      requests.push({ url, init });
      return handler(url, init) as unknown as Response;
    },
    now: () => now,
  };

  return {
    runtime,
    requests,
    setHandler: (next: Handler) => {
      handler = next;
    },
    advance: (ms: number) => {
      now += ms;
    },
    tokens: () => (stored ? (JSON.parse(stored) as StoredTokens) : null),
  };
}

const VALID: StoredTokens = { accessToken: 'access-1', refreshToken: 'refresh-1', expiresAt: 1_000_000 + 3_600_000, email: 'a@example.com', accountId: 'sub-a' };
const EXPIRED: StoredTokens = { ...VALID, expiresAt: 1_000_000 - 1 };

describe('ExpoGoogleDriveBackupService — sign-in', () => {
  it('stores tokens with the account email and OpenID sub', async () => {
    const env = makeRuntime();
    env.setHandler(() => respond(200, { email: 'owner@example.com', sub: 'google-sub-1' }));
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await service.signIn();

    expect(env.runtime.authorize).toHaveBeenCalledWith(
      'client-123.apps.googleusercontent.com',
      'com.metriqo.invoice:/oauth2redirect',
      expect.arrayContaining([DRIVE_APPDATA_SCOPE]),
    );
    expect(env.tokens()).toMatchObject({ accessToken: 'new-access', refreshToken: 'new-refresh', email: 'owner@example.com', accountId: 'google-sub-1' });
    await expect(service.getAccountId()).resolves.toBe('google-sub-1');
  });

  it('rejects a token without the Drive app-folder scope and stays signed out', async () => {
    const env = makeRuntime();
    env.runtime.authorize.mockResolvedValueOnce({ accessToken: 'x', refreshToken: 'y', expiresIn: 3600, scope: 'openid email' });
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await expect(service.signIn()).rejects.toBeInstanceOf(DriveUnavailableError);
    await expect(service.isSignedIn()).resolves.toBe(false);
  });

  it('propagates a cancelled sign-in without storing anything', async () => {
    const env = makeRuntime();
    env.runtime.authorize.mockRejectedValueOnce(new SignInCancelledError());
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await expect(service.signIn()).rejects.toThrow(/cancelled/);
    expect(env.tokens()).toBeNull();
  });

  it('fails clearly when the build has no client id', async () => {
    const env = makeRuntime();
    env.runtime.getClientId = () => undefined;
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await expect(service.signIn()).rejects.toThrow(/not configured/);
    expect(env.runtime.authorize).not.toHaveBeenCalled();
  });

  it('refuses to start sign-in while offline', async () => {
    const env = makeRuntime();
    env.runtime.isOffline = async () => true;
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await expect(service.signIn()).rejects.toBeInstanceOf(OfflineError);
  });

  it('signOut clears the session and revokes the refresh token', async () => {
    const env = makeRuntime({ tokens: VALID });
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await service.signOut();

    expect(env.tokens()).toBeNull();
    expect(env.runtime.revoke).toHaveBeenCalledWith('client-123.apps.googleusercontent.com', 'refresh-1');
  });
});

describe('ExpoGoogleDriveBackupService — token refresh (D2/D3)', () => {
  it('a 401 refreshes once, retries, and keeps the refresh token (D2)', async () => {
    const env = makeRuntime({ tokens: VALID });
    let calls = 0;
    env.setHandler(() => {
      calls += 1;
      return calls === 1 ? respond(401) : respond(200, { files: [] });
    });
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await expect(service.listBackups()).resolves.toEqual([]);

    expect(env.runtime.refresh).toHaveBeenCalledTimes(1);
    expect(env.tokens()).toMatchObject({ accessToken: 'refreshed-access', refreshToken: 'refresh-1' });
    expect(env.requests[1].init.headers).toMatchObject({ Authorization: 'Bearer refreshed-access' });
  });

  it('a second 401 after a refresh reports signed-out but does not wipe the session', async () => {
    const env = makeRuntime({ tokens: VALID });
    env.setHandler(() => respond(401));
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await expect(service.listBackups()).rejects.toBeInstanceOf(NotSignedInError);
    expect(env.tokens()?.refreshToken).toBe('refresh-1');
  });

  it('a network failure during refresh keeps the session (D3)', async () => {
    const env = makeRuntime({ tokens: EXPIRED });
    env.runtime.refresh.mockRejectedValueOnce(new TypeError('Network request failed'));
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await expect(service.listBackups()).rejects.toBeInstanceOf(OfflineError);
    expect(env.tokens()).toMatchObject({ refreshToken: 'refresh-1' });
    await expect(service.isSignedIn()).resolves.toBe(true);
  });

  it('a Google server error during refresh keeps the session (D3)', async () => {
    const env = makeRuntime({ tokens: EXPIRED });
    env.runtime.refresh.mockRejectedValueOnce(oauthError('server_error'));
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await expect(service.listBackups()).rejects.toBeInstanceOf(DriveUnavailableError);
    await expect(service.isSignedIn()).resolves.toBe(true);
  });

  it('invalid_grant (revoked or expired grant) signs out', async () => {
    const env = makeRuntime({ tokens: EXPIRED });
    env.runtime.refresh.mockRejectedValueOnce(oauthError('invalid_grant'));
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await expect(service.listBackups()).rejects.toBeInstanceOf(NotSignedInError);
    await expect(service.isSignedIn()).resolves.toBe(false);
  });

  it('concurrent requests share one refresh', async () => {
    const env = makeRuntime({ tokens: EXPIRED });
    let release: (value: DriveTokenResult) => void = () => undefined;
    env.runtime.refresh.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    env.setHandler(() => respond(200, { files: [] }));
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    const both = Promise.all([service.listBackups(), service.listBackups()]);
    await new Promise((r) => setTimeout(r, 0));
    release({ accessToken: 'shared', refreshToken: null, expiresIn: 3600, scope: SCOPE });
    await both;

    expect(env.runtime.refresh).toHaveBeenCalledTimes(1);
  });

  it('a fresh token is used without refreshing', async () => {
    const env = makeRuntime({ tokens: VALID });
    env.setHandler(() => respond(200, { files: [] }));
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await service.listBackups();

    expect(env.runtime.refresh).not.toHaveBeenCalled();
  });
});

describe('ExpoGoogleDriveBackupService — Drive requests', () => {
  it('classifies a full Drive with status and reason', async () => {
    const env = makeRuntime({ tokens: VALID });
    env.setHandler(() => respond(403, { error: { errors: [{ reason: 'storageQuotaExceeded' }] } }));
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    const error = await service.uploadBackup('a.json', '{}').catch((err: unknown) => err);

    expect(error).toBeInstanceOf(DriveUnavailableError);
    expect(error).toMatchObject({ status: 403, reason: 'storageQuotaExceeded' });
  });

  it('a fetch that throws is reported as offline', async () => {
    const env = makeRuntime({ tokens: VALID });
    env.runtime.fetch = async () => {
      throw new TypeError('Network request failed');
    };
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await expect(service.listBackups()).rejects.toBeInstanceOf(OfflineError);
  });

  it('uploads small files as multipart into appDataFolder with appProperties', async () => {
    const env = makeRuntime({ tokens: VALID });
    env.setHandler(() => respond(200, { id: 'f1', name: 'a.json', createdTime: '2026-11-11T00:00:00Z', size: '2', md5Checksum: 'abc' }));
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    const file = await service.uploadBackup('a.json', '{}', { appProperties: { app: 'metriqo-invoice', installId: 'i1' } });

    expect(file).toMatchObject({ id: 'f1', sizeBytes: 2, md5Checksum: 'abc' });
    expect(env.requests[0].url).toContain('uploadType=multipart');
    expect(String(env.requests[0].init.body)).toContain('"parents":["appDataFolder"]');
    expect(String(env.requests[0].init.body)).toContain('"installId":"i1"');
  });

  it('uploads large files through a resumable session', async () => {
    const env = makeRuntime({ tokens: VALID });
    env.setHandler((url) =>
      url.includes('uploadType=resumable')
        ? respond(200, {}, { location: 'https://upload.example/session-1' })
        : respond(200, { id: 'big', name: 'big.json', createdTime: '2026-11-11T00:00:00Z', size: String(MULTIPART_MAX_BYTES + 1) }),
    );
    const service = new ExpoGoogleDriveBackupService(env.runtime);
    const content = 'x'.repeat(MULTIPART_MAX_BYTES + 1);

    const file = await service.uploadBackup('big.json', content);

    expect(file.id).toBe('big');
    expect(env.requests).toHaveLength(2);
    expect(env.requests[1]).toMatchObject({ url: 'https://upload.example/session-1', init: { method: 'PUT', body: content } });
  });

  it('lists every page, filtered to Metriqo backups, newest first', async () => {
    const env = makeRuntime({ tokens: VALID });
    env.setHandler((url) =>
      url.includes('pageToken=p2')
        ? respond(200, { files: [{ id: 'old', name: 'metriqo-backup-old.json', createdTime: '2026-01-01T00:00:00Z' }] })
        : respond(200, { files: [{ id: 'new', name: 'metriqo-backup-new.json', createdTime: '2026-02-01T00:00:00Z' }], nextPageToken: 'p2' }),
    );
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    const files = await service.listBackups();

    expect(files.map((f) => f.id)).toEqual(['new', 'old']);
    expect(decodeURIComponent(env.requests[0].url)).toContain("appProperties has { key='app' and value='metriqo-invoice' }");
  });

  it('treats deleting an already-deleted file as done', async () => {
    const env = makeRuntime({ tokens: VALID });
    env.setHandler(() => respond(404, { error: { errors: [{ reason: 'notFound' }] } }));
    const service = new ExpoGoogleDriveBackupService(env.runtime);

    await expect(service.deleteBackup('gone')).resolves.toBeUndefined();
  });
});
