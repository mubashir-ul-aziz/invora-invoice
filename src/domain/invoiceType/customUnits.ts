import { GENERIC_UNITS, LENGTH_UNITS, TIME_UNITS, WEIGHT_UNITS } from './units';

/**
 * The four places a "Unit" dropdown appears (the generic `unit` field, plus
 * the three measurement unit selectors). A business owner can extend any of
 * them with their own unit — see `BusinessRepository.addCustomUnit()` — on
 * top of the fixed catalog below, so "Kg, Gram, Pound…" style built-ins never
 * have to anticipate every unit a real business might sell in.
 */
export type UnitFieldKind = 'generic' | 'weight' | 'length' | 'time';

export type CustomUnitsMap = Record<UnitFieldKind, string[]>;

export const EMPTY_CUSTOM_UNITS: CustomUnitsMap = {
  generic: [],
  weight: [],
  length: [],
  time: [],
};

export const UNIT_FIELD_KINDS: UnitFieldKind[] = ['generic', 'weight', 'length', 'time'];

export function isUnitFieldKind(value: string): value is UnitFieldKind {
  return (UNIT_FIELD_KINDS as string[]).includes(value);
}

/** The fixed dropdown choices for one unit kind, before any business-added custom units are merged in. */
export function baseUnitOptionsFor(kind: UnitFieldKind): { value: string; label: string }[] {
  switch (kind) {
    case 'generic':
      return GENERIC_UNITS;
    case 'weight':
      return WEIGHT_UNITS.map((u) => ({ value: u.value, label: u.label }));
    case 'length':
      return LENGTH_UNITS.map((u) => ({ value: u.value, label: u.label }));
    case 'time':
      return TIME_UNITS.map((u) => ({ value: u.value, label: u.label }));
  }
}

/**
 * Combines a kind's fixed options with its business-added custom units,
 * de-duplicating case-insensitively — a custom unit that just re-types an
 * existing choice (e.g. "KG" when "kg" is already a base option) never shows
 * up twice.
 */
export function mergeUnitOptions(
  base: { value: string; label: string }[],
  customUnits: string[],
): { value: string; label: string }[] {
  const seen = new Set(base.map((option) => option.value.trim().toLowerCase()));
  const merged = [...base];
  for (const unit of customUnits) {
    const key = unit.trim().toLowerCase();
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push({ value: unit.trim(), label: unit.trim() });
  }
  return merged;
}

export interface UnitOptionGroup {
  kind: UnitFieldKind;
  /** The pricing methods that use this unit list, e.g. "Length, Area & Volume". */
  title: string;
  options: { value: string; label: string }[];
}

export interface UnitDropdownSections {
  /** Section 1: the current pricing method's own units (base + business-added). */
  current: { value: string; label: string }[];
  /** Section 2 ("All Units"): every other unit list, grouped by pricing method, with no unit repeated. */
  others: UnitOptionGroup[];
}

/** Measurement families first, so "kg"/"m"/"hr" stay grouped under Weight/Length/Time rather than General. */
const ALL_UNITS_GROUP_ORDER: { kind: UnitFieldKind; title: string }[] = [
  { kind: 'weight', title: 'Weight' },
  { kind: 'length', title: 'Length, Area & Volume' },
  { kind: 'time', title: 'Time' },
  { kind: 'generic', title: 'General, Quantity & Service' },
];

/**
 * Builds the sectioned unit dropdown for one field: its own units first, then
 * every other existing unit list (base + business-added) grouped by pricing
 * method. Reuses `baseUnitOptionsFor`/`mergeUnitOptions` — no new unit data.
 * A unit already listed (same value or same label, case-insensitive — e.g.
 * generic "hr" and time "hour"/"hr") is never shown twice.
 *
 * Every unit is selectable on every field, the same way a custom unit is: a
 * unit is only a label on the line (quantity × price per that unit), never
 * converted, so picking one never changes the calculation.
 */
export function buildUnitDropdownSections(kind: UnitFieldKind, customUnits: CustomUnitsMap): UnitDropdownSections {
  const current = mergeUnitOptions(baseUnitOptionsFor(kind), customUnits[kind] ?? []);
  const seen = new Set<string>();
  const remember = (option: { value: string; label: string }) => {
    seen.add(option.value.trim().toLowerCase());
    seen.add(option.label.trim().toLowerCase());
  };
  current.forEach(remember);

  const others: UnitOptionGroup[] = [];
  for (const group of ALL_UNITS_GROUP_ORDER) {
    if (group.kind === kind) {
      continue;
    }
    const options = mergeUnitOptions(baseUnitOptionsFor(group.kind), customUnits[group.kind] ?? []).filter(
      (option) => !seen.has(option.value.trim().toLowerCase()) && !seen.has(option.label.trim().toLowerCase()),
    );
    options.forEach(remember);
    if (options.length > 0) {
      others.push({ kind: group.kind, title: group.title, options });
    }
  }
  return { current, others };
}

/**
 * Adds one new custom unit to a kind's existing list, trimming whitespace and
 * skipping it (returning `existing` unchanged) when it's blank or already
 * present — either as a base option or a previously-added custom one — so
 * the same unit can never be saved twice under different casing.
 */
export function addCustomUnitToList(
  existing: string[],
  label: string,
  base: { value: string; label: string }[],
): string[] {
  const trimmed = label.trim();
  if (!trimmed) {
    return existing;
  }
  const key = trimmed.toLowerCase();
  const alreadyKnown =
    base.some((option) => option.value.trim().toLowerCase() === key) ||
    existing.some((unit) => unit.trim().toLowerCase() === key);
  if (alreadyKnown) {
    return existing;
  }
  return [...existing, trimmed];
}

/** Parses the `custom_units` JSON column, tolerating null/malformed values — same defensive shape as `parseCustomFieldKeys`. */
export function parseCustomUnitsMap(raw: string | null | undefined): CustomUnitsMap {
  if (!raw) {
    return { ...EMPTY_CUSTOM_UNITS };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { ...EMPTY_CUSTOM_UNITS };
    }
    const result: CustomUnitsMap = { ...EMPTY_CUSTOM_UNITS };
    for (const kind of UNIT_FIELD_KINDS) {
      const value = (parsed as Record<string, unknown>)[kind];
      if (Array.isArray(value)) {
        result[kind] = value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      }
    }
    return result;
  } catch {
    return { ...EMPTY_CUSTOM_UNITS };
  }
}
