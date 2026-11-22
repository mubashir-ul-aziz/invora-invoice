import {
  addCustomUnitToList,
  baseUnitOptionsFor,
  buildUnitDropdownSections,
  EMPTY_CUSTOM_UNITS,
  mergeUnitOptions,
  parseCustomUnitsMap,
} from '../customUnits';

describe('baseUnitOptionsFor', () => {
  it('returns the fixed generic unit choices', () => {
    expect(baseUnitOptionsFor('generic').map((o) => o.value)).toContain('pcs');
  });

  it('returns the real weight unit table', () => {
    expect(baseUnitOptionsFor('weight').map((o) => o.value)).toEqual(['kg', 'g', 'lb', 'oz']);
  });
});

describe('mergeUnitOptions', () => {
  it('appends custom units after the base list', () => {
    const merged = mergeUnitOptions(baseUnitOptionsFor('generic'), ['roll', 'sqft']);
    expect(merged.map((o) => o.value)).toEqual(['pcs', 'unit', 'box', 'pack', 'set', 'dozen', 'hr', 'kg', 'ltr', 'm', 'roll', 'sqft']);
  });

  it('de-duplicates a custom unit that re-types an existing base option, case-insensitively', () => {
    const merged = mergeUnitOptions(baseUnitOptionsFor('generic'), ['PCS', 'roll']);
    expect(merged.filter((o) => o.value.toLowerCase() === 'pcs')).toHaveLength(1);
    expect(merged.map((o) => o.value)).toContain('roll');
  });

  it('ignores blank custom units', () => {
    const merged = mergeUnitOptions(baseUnitOptionsFor('generic'), ['  ']);
    expect(merged).toHaveLength(baseUnitOptionsFor('generic').length);
  });
});

describe('addCustomUnitToList', () => {
  const base = baseUnitOptionsFor('generic');

  it('adds a new unit, trimmed', () => {
    expect(addCustomUnitToList([], '  roll  ', base)).toEqual(['roll']);
  });

  it('is a no-op for a unit that already exists in the base catalog (case-insensitive)', () => {
    expect(addCustomUnitToList([], 'PCS', base)).toEqual([]);
  });

  it('is a no-op for a unit already added previously', () => {
    expect(addCustomUnitToList(['roll'], 'Roll', base)).toEqual(['roll']);
  });

  it('is a no-op for a blank label', () => {
    expect(addCustomUnitToList(['roll'], '   ', base)).toEqual(['roll']);
  });

  it('never produces duplicates across repeated additions', () => {
    let units: string[] = [];
    units = addCustomUnitToList(units, 'bag', base);
    units = addCustomUnitToList(units, 'bag', base);
    units = addCustomUnitToList(units, 'Bag', base);
    expect(units).toEqual(['bag']);
  });
});

describe('parseCustomUnitsMap', () => {
  it('returns empty lists for null/malformed input', () => {
    expect(parseCustomUnitsMap(null)).toEqual({ generic: [], weight: [], length: [], time: [] });
    expect(parseCustomUnitsMap('not json')).toEqual({ generic: [], weight: [], length: [], time: [] });
  });

  it('round-trips a saved map', () => {
    const raw = JSON.stringify({ generic: ['roll'], weight: [], length: ['fathom'], time: [] });
    expect(parseCustomUnitsMap(raw)).toEqual({ generic: ['roll'], weight: [], length: ['fathom'], time: [] });
  });

  it('drops non-string entries and unknown kinds', () => {
    const raw = JSON.stringify({ generic: ['roll', 42, null], bogus: ['x'] });
    expect(parseCustomUnitsMap(raw)).toEqual({ generic: ['roll'], weight: [], length: [], time: [] });
  });
});

describe('buildUnitDropdownSections', () => {
  const allValues = (sections: ReturnType<typeof buildUnitDropdownSections>) => [
    ...sections.current.map((o) => o.value),
    ...sections.others.flatMap((g) => g.options.map((o) => o.value)),
  ];

  it("lists the field's own units first, in their existing order", () => {
    const sections = buildUnitDropdownSections('weight', EMPTY_CUSTOM_UNITS);
    expect(sections.current.map((o) => o.value)).toEqual(['kg', 'g', 'lb', 'oz']);
  });

  it('groups every other unit list by pricing method, skipping its own', () => {
    expect(buildUnitDropdownSections('weight', EMPTY_CUSTOM_UNITS).others.map((g) => g.kind)).toEqual([
      'length',
      'time',
      'generic',
    ]);
    expect(buildUnitDropdownSections('generic', EMPTY_CUSTOM_UNITS).others.map((g) => g.kind)).toEqual([
      'weight',
      'length',
      'time',
    ]);
  });

  it.each(['generic', 'weight', 'length', 'time'] as const)('never repeats a unit (by value or label) for %s', (kind) => {
    const sections = buildUnitDropdownSections(kind, EMPTY_CUSTOM_UNITS);
    const values = allValues(sections).map((v) => v.toLowerCase());
    expect(new Set(values).size).toBe(values.length);
    const labels = [...sections.current, ...sections.others.flatMap((g) => g.options)].map((o) => o.label.toLowerCase());
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('drops generic duplicates of measurement units (kg, m, hr) from the generic picker’s All Units', () => {
    const sections = buildUnitDropdownSections('generic', EMPTY_CUSTOM_UNITS);
    const others = sections.others.flatMap((g) => g.options.map((o) => o.value));
    expect(others).not.toContain('kg');
    expect(others).not.toContain('m');
    expect(others).not.toContain('hour'); // generic already offers "hr"
    expect(others).toEqual(expect.arrayContaining(['g', 'lb', 'oz', 'cm', 'ft', 'minute', 'day']));
  });

  it('includes business-added custom units, in their own group', () => {
    const sections = buildUnitDropdownSections('weight', { ...EMPTY_CUSTOM_UNITS, weight: ['stone'], generic: ['roll'] });
    expect(sections.current.map((o) => o.value)).toContain('stone');
    expect(sections.others.find((g) => g.kind === 'generic')?.options.map((o) => o.value)).toContain('roll');
  });

  it('offers every other unit family on measurement fields too', () => {
    const others = buildUnitDropdownSections('weight', EMPTY_CUSTOM_UNITS).others.flatMap((g) => g.options.map((o) => o.value));
    expect(others).toEqual(expect.arrayContaining(['m', 'cm', 'hour', 'minute', 'pcs', 'box']));
  });
});
