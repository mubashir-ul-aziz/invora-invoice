import * as Crypto from 'expo-crypto';

import type { ContentHasher } from './ContentHasher';

/** `expo-crypto` (already a dependency) — native SHA-256/MD5 over the UTF-8 bytes. No Jest coverage (native module). */
export const expoContentHasher: ContentHasher = {
  fingerprint: (content) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, content),
  async md5(content) {
    try {
      return await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.MD5, content);
    } catch {
      return null;
    }
  },
};
