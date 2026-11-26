/**
 * Jest-only SHA-256 (Node's `crypto`), standing in for `expo-crypto`'s
 * `digestStringAsync(SHA256, …)`, which the app wires in `data/container.ts`.
 * Both produce the lowercase hex digest of the UTF-8 input. Never imported by app code.
 */
// The project has no Node type definitions, and this is only needed in tests.
declare const require: (id: string) => {
  createHash(algorithm: string): { update(data: string, encoding: string): { digest(encoding: string): string } };
};

export async function nodeSha256Hex(input: string): Promise<string> {
  return require('crypto').createHash('sha256').update(input, 'utf8').digest('hex');
}
