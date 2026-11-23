import { businessCodeFromUuid, generateBusinessCode, randomUuid } from '../id';

describe('business code generation (UUID-based)', () => {
  it('maps a UUID to 6 digits deterministically', () => {
    // Expected values computed by hand: 100000 + (last 12 hex digits as a number) mod 900000.
    expect(businessCodeFromUuid('00000000-0000-4000-8000-000000000000')).toBe('100000');
    expect(businessCodeFromUuid('ffffffff-ffff-4fff-bfff-ffffffffffff')).toBe('210655'); // 0xffffffffffff % 900000 = 110655
    expect(businessCodeFromUuid('00000000-0000-4000-8000-123456789abc')).toBe('243868'); // 0x123456789abc % 900000 = 143868
    expect(businessCodeFromUuid('00000000-0000-4000-8000-123456789ABC')).toBe('243868');
  });

  it('rejects anything that is not a UUID instead of inventing a code', () => {
    expect(() => businessCodeFromUuid('')).toThrow();
    expect(() => businessCodeFromUuid('483920')).toThrow();
    expect(() => businessCodeFromUuid('not-a-uuid-at-all-xxxxxxxxxxxxxxxxxxxx')).toThrow();
  });

  it('uses the injected UUID source and never Math.random', () => {
    const mathRandom = jest.spyOn(Math, 'random');
    expect(generateBusinessCode(() => '00000000-0000-4000-8000-000000000001')).toBe('100001');
    const codes = Array.from({ length: 200 }, () => generateBusinessCode());
    expect(mathRandom).not.toHaveBeenCalled();
    mathRandom.mockRestore();
    for (const code of codes) {
      expect(code).toMatch(/^[1-9]\d{5}$/);
    }
    // 200 draws from 900,000 values: a repeat is possible but very unlikely (~2%); many repeats would mean a broken source.
    expect(new Set(codes).size).toBeGreaterThan(195);
  });

  it('randomUuid returns a version-4 UUID', () => {
    expect(randomUuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });
});
