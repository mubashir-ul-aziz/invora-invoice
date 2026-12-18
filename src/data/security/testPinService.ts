import { InMemoryAppPinRepository } from './InMemoryAppPinRepository';
import { PinService } from './PinService';

/** Jest-only `PinService`: no database, no native crypto. Never imported by app code. */
export function createTestPinService(now?: () => number): PinService {
  let salts = 0;
  return new PinService(
    new InMemoryAppPinRepository(),
    { createSalt: () => `salt-${(salts += 1)}`, hash: async (input) => `hash(${input})` },
    now,
  );
}
