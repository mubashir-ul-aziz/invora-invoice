/**
 * Jest-only accessibility check: walks a rendered tree (RNTL `toJSON()`) and
 * asserts every host `TextInput` has a non-empty spoken name with no literal
 * "*" (a required marker must be spoken as "required"). Returns the names so
 * a test can also assert specific ones. Never imported by app code.
 */
type JsonNode = { type: string; props: Record<string, unknown>; children: (JsonNode | string)[] | null };

export function collectInputNames(view: { toJSON: () => unknown }): unknown[] {
  const names: unknown[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const host = node as JsonNode;
    if (host.type === 'TextInput') names.push(host.props.accessibilityLabel);
    host.children?.forEach(walk);
  };
  walk(view.toJSON());
  return names;
}

export function expectEveryInputNamed(view: { toJSON: () => unknown }): string[] {
  const names = collectInputNames(view);
  expect(names.length).toBeGreaterThan(0);
  for (const name of names) {
    expect(typeof name).toBe('string');
    expect((name as string).trim()).not.toBe('');
    expect(name).not.toMatch(/[*]/);
  }
  return names as string[];
}
