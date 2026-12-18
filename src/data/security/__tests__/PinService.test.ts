import { getTestDatabase } from '@/data/db/testSqliteDatabase';

import { PinService } from '../PinService';
import { SqliteAppPinRepository } from '../SqliteAppPinRepository';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

/** Runs against the real `app_pin` table (in-memory SQLite). */
describe('PinService on the app_pin table', () => {
  let now = 1_000_000;
  let salts = 0;
  const create = () =>
    new PinService(
      new SqliteAppPinRepository(),
      { createSalt: () => `salt-${(salts += 1)}`, hash: async (input) => `h${[...input].reverse().join('')}` },
      () => now,
    );
  const rows = () => getTestDatabase().sqlite.prepare('SELECT * FROM app_pin').all() as Record<string, unknown>[];

  beforeEach(() => {
    now = 1_000_000;
    getTestDatabase().sqlite.exec('DELETE FROM app_pin');
  });

  it('saves one row, without the PIN itself, and checks it', async () => {
    const service = create();
    await expect(service.hasPin()).resolves.toBe(false);
    await service.setPin('1234');
    await service.setPin('5678');

    expect(rows()).toHaveLength(1);
    expect(Object.values(rows()[0])).not.toContain('5678');
    await expect(service.verify('1234')).resolves.toEqual({ status: 'wrong', waitMs: 0 });
    await expect(service.verify('5678')).resolves.toEqual({ status: 'ok' });

    await service.removePin();
    expect(rows()).toHaveLength(0);
  });

  it.each(['', '123', '12345', '12a4', '١٢٣٤'])('refuses "%s" as a PIN', async (pin) => {
    await expect(create().setPin(pin)).rejects.toThrow();
    expect(rows()).toHaveLength(0);
  });

  it('makes the user wait after 5 wrong PINs, also after a restart, and longer each time', async () => {
    await create().setPin('1234');
    for (let i = 0; i < 4; i += 1) {
      await expect(create().verify('0000')).resolves.toEqual({ status: 'wrong', waitMs: 0 });
    }
    await expect(create().verify('0000')).resolves.toEqual({ status: 'wrong', waitMs: 30_000 });
    // The right PIN isn't even checked while waiting.
    await expect(create().verify('1234')).resolves.toEqual({ status: 'waiting', waitMs: 30_000 });

    now += 30_000;
    await expect(create().verify('0000')).resolves.toEqual({ status: 'wrong', waitMs: 60_000 });
    now += 60_000;
    await expect(create().verify('1234')).resolves.toEqual({ status: 'ok' });
    // A correct PIN starts the count again.
    await expect(create().verify('0000')).resolves.toEqual({ status: 'wrong', waitMs: 0 });
  });

  it("doesn't keep the owner out when the phone's clock is moved back", async () => {
    await create().setPin('1234');
    for (let i = 0; i < 5; i += 1) {
      await create().verify('0000');
    }
    now -= 3 * 24 * 60 * 60_000;
    await expect(create().verify('1234')).resolves.toEqual({ status: 'ok' });
  });
});
