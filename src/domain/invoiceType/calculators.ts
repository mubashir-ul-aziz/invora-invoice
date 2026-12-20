import type { MeasurementMode } from '@/domain/invoice/types';
import { decimalFromNumber, decimalToText, multiplyDecimals } from '@/domain/shared/exactDecimal';
import { formatExactDecimal, formatMeasure } from '@/domain/shared/numberDisplay';

import type { FieldKey } from './fieldCatalog';
import { getInvoiceTypeDefinition, type InvoiceTypeId } from './invoiceTypeRegistry';

/** A measurement for display: at most 2 decimals, truncated ("86.625" → "86.62"); pricing keeps the full value. See `formatMeasure`. */
function fmt(value: number | null): string {
  if (value == null) return '0';
  return formatMeasure(value);
}

/** `"12 m"` — or just `"12"` when no unit is set. */
function withUnit(value: number | null, unit: string | null | undefined): string {
  return unit ? `${fmt(value)} ${unit}` : fmt(value);
}

/**
 * An AREA/VOLUME line's billable measurement exactly as `calculateLineTotal` prices it — the exact product of its
 * factors (`3.5 × 2.25` → "7.875"), or the entered total in Enter Total mode — never cut to 2 decimals, so the
 * shown measurement × unit price is the shown subtotal. Not-yet-valid preview input falls back to `fmt`.
 */
function exactMeasurement(pricingMethodId: InvoiceTypeId, measurements: PricingMeasurements): string {
  const factors = pricingQuantityFactors(pricingMethodId, measurements);
  if (!factors.every(Number.isFinite)) {
    return fmt(derivePricingQuantity(pricingMethodId, measurements));
  }
  return formatExactDecimal(multiplyDecimals(factors.map(decimalFromNumber)));
}

/** The unit suffix of an AREA/VOLUME measurement: the length unit squared/cubed (`m` → `m²`), or `''` when none is set. */
function poweredUnit(lengthUnit: string | null | undefined, kind: 'area' | 'volume'): string {
  if (!lengthUnit) return '';
  return `${lengthUnit}${kind === 'area' ? '²' : '³'}`;
}

/**
 * Whether this method's "Enter Total" measurement mode needs its own input
 * (`InvoiceItemSnapshot.totalMeasurement`). Only AREA and VOLUME derive their
 * billable measurement from several inputs; every other method already has a
 * single measurement input (quantity, weight, length or duration), which the
 * Enter Total mode simply reuses — so there is never a second calculation.
 */
export function usesSeparateTotalMeasurement(pricingMethodId: InvoiceTypeId): boolean {
  const { calculationKind } = getInvoiceTypeDefinition(pricingMethodId);
  return calculationKind === 'area' || calculationKind === 'volume';
}

/** Whether a line's billable measurement is its directly-entered `totalMeasurement` (AREA/VOLUME in Enter Total mode) rather than calculated from its inputs. */
export function isDirectTotalMeasurement(
  pricingMethodId: InvoiceTypeId,
  measurements: Pick<PricingMeasurements, 'measurementMode'>,
): boolean {
  return measurements.measurementMode === 'total' && usesSeparateTotalMeasurement(pricingMethodId);
}

/**
 * Which line fields make up a method's billable measurement (Calculate mode)
 * and which field holds its unit — the inputs the measurement-mode tabs
 * switch between. Reads the same `calculationKind` dispatch as
 * `derivePricingQuantity`, so the two can never disagree.
 */
export function getMeasurementFieldKeys(pricingMethodId: InvoiceTypeId): {
  inputs: FieldKey[];
  unit: 'unit' | 'weightUnit' | 'lengthUnit' | 'timeUnit';
} {
  const { calculationKind } = getInvoiceTypeDefinition(pricingMethodId);
  switch (calculationKind) {
    case 'weight':
      return { inputs: ['weight'], unit: 'weightUnit' };
    case 'length':
      return { inputs: ['length'], unit: 'lengthUnit' };
    case 'area':
      return { inputs: ['length', 'width'], unit: 'lengthUnit' };
    case 'volume':
      return { inputs: ['length', 'width', 'height'], unit: 'lengthUnit' };
    case 'time':
      return { inputs: ['quantity'], unit: 'timeUnit' };
    case 'quantityTimesPrice':
    default:
      return { inputs: ['quantity'], unit: 'unit' };
  }
}

/**
 * A short, method-aware description of a line's measurement — e.g.
 * "5 m × 4 m = 20 m²" for a calculated AREA line, "20 m²" for a directly
 * entered one, "25 kg" for WEIGHT, "5 hour" for TIME — used anywhere a line
 * is listed (Create Invoice Items, Review, Invoice Detail, the PDF) so the
 * calculation itself is visible, not just the resulting total. A directly
 * entered total shows only that total: never its (possibly stale) dimensions.
 * Falls back to a plain "quantity unit" reading for the quantity-priced methods.
 * The AREA/VOLUME result is exact ("3.5 m × 2.25 m = 7.875 m²"); the
 * dimensions and every other measurement keep the 2-decimal display.
 */
export function describeLineMeasurement(
  pricingMethodId: InvoiceTypeId,
  measurements: PricingMeasurements & { unit?: string | null; weightUnit?: string | null; lengthUnit?: string | null; timeUnit?: string | null },
): string | null {
  const { calculationKind } = getInvoiceTypeDefinition(pricingMethodId);
  switch (calculationKind) {
    case 'weight':
      return measurements.weight != null ? withUnit(measurements.weight, measurements.weightUnit) : null;
    case 'length':
      return measurements.length != null ? withUnit(measurements.length, measurements.lengthUnit) : null;
    case 'area':
    case 'volume': {
      const unit = measurements.lengthUnit ?? '';
      const resultUnit = poweredUnit(unit, calculationKind);
      // The result is shown exactly (7.875 m², not 7.87 m²): it is what the line is priced from.
      const result = () => {
        const text = exactMeasurement(pricingMethodId, measurements);
        return resultUnit ? `${text} ${resultUnit}` : text;
      };
      if (isDirectTotalMeasurement(pricingMethodId, measurements)) {
        return measurements.totalMeasurement != null ? result() : null;
      }
      const dims =
        calculationKind === 'area'
          ? [measurements.length, measurements.width]
          : [measurements.length, measurements.width, measurements.height];
      if (dims.some((value) => value == null)) return null;
      return `${dims.map((value) => withUnit(value, unit)).join(' × ')} = ${result()}`;
    }
    case 'time':
      return measurements.quantity != null ? withUnit(measurements.quantity, measurements.timeUnit) : null;
    case 'quantityTimesPrice':
    default:
      return measurements.quantity != null ? withUnit(measurements.quantity, measurements.unit) : null;
  }
}

/**
 * The billable quantity a line resolves to, with its unit — e.g. "200 ft²"
 * for AREA (length × width), "25 kg" for WEIGHT, "8 hour" for TIME. Shown
 * beside the price so the calculation is visible in both price modes; in
 * Total Item Price mode it is display-only (never part of the line total).
 * AREA/VOLUME show the exact result ("7.875 m²"), like `describeLineMeasurement`.
 */
export function describeCalculatedQuantity(
  pricingMethodId: InvoiceTypeId,
  measurements: PricingMeasurements & { unit?: string | null; weightUnit?: string | null; lengthUnit?: string | null; timeUnit?: string | null },
): string {
  const { calculationKind } = getInvoiceTypeDefinition(pricingMethodId);
  const quantity = derivePricingQuantity(pricingMethodId, measurements);
  const suffix = billableUnit(pricingMethodId, measurements);
  // AREA/VOLUME: exact, as priced (see `exactMeasurement`); every other method's input already has ≤ 2 decimals.
  const text =
    calculationKind === 'area' || calculationKind === 'volume' ? exactMeasurement(pricingMethodId, measurements) : fmt(quantity);
  return `${text}${suffix ? ` ${suffix}` : ''}`;
}

/** The unit fields a line can carry: one per kind of measurement. */
export interface LineUnits {
  unit?: string | null;
  weightUnit?: string | null;
  lengthUnit?: string | null;
  timeUnit?: string | null;
}

/**
 * The unit a line's billable quantity is counted in — and so what one unit price buys: "m²" for AREA ("m" squared),
 * "m³" for VOLUME, the weight unit for WEIGHT, the length unit for LENGTH, the time unit for TIME, and the line's
 * Unit ("pcs", "box") for the quantity-priced methods. `''` when the line has no such unit set.
 */
export function billableUnit(pricingMethodId: InvoiceTypeId, units: LineUnits): string {
  const { calculationKind } = getInvoiceTypeDefinition(pricingMethodId);
  const lengthUnit = units.lengthUnit?.trim() ?? '';
  switch (calculationKind) {
    case 'weight':
      return units.weightUnit?.trim() ?? '';
    case 'length':
      return lengthUnit;
    case 'area':
      return poweredUnit(lengthUnit, 'area');
    case 'volume':
      return poweredUnit(lengthUnit, 'volume');
    case 'time':
      return units.timeUnit?.trim() ?? '';
    case 'quantityTimesPrice':
    default:
      return units.unit?.trim() ?? '';
  }
}

/**
 * The raw measurement fields a line can carry — a superset of every pricing
 * method's inputs. `domain/invoice/calculations.ts`'s `calculateLineTotal`
 * is the only caller; this module's whole job is turning these raw inputs
 * into the single "billable quantity" that gets multiplied by unit price,
 * per the method's `calculationKind` (`invoiceTypeRegistry.ts`) — so that
 * formula lives in exactly one place instead of being re-derived inline
 * every time a screen or repository needs a line total.
 */
export interface PricingMeasurements {
  quantity: number | null;
  weight: number | null;
  length: number | null;
  width: number | null;
  height: number | null;
  /** Absent means `'calculate'` — every caller that predates the measurement-mode tabs keeps its formula. */
  measurementMode?: MeasurementMode;
  /** The directly-entered AREA/VOLUME measurement; only read in `'total'` mode (see `isDirectTotalMeasurement`). */
  totalMeasurement?: number | null;
}

/**
 * quantity × unit price = subtotal (§9 of the brief). The billable quantity
 * itself is method-specific:
 *
 * - GENERAL / QUANTITY / SERVICE / CUSTOM: the quantity field (defaults to 1
 *   — a line with no quantity field at all, e.g. a Custom method without
 *   Quantity, is still exactly one of that item). This is *not* a fallback for
 *   a cleared Quantity field: the line editor's schema rejects that ("Quantity
 *   is required.") before it can be saved. Kept for existing saved lines.
 * - WEIGHT: the weight value.
 * - LENGTH: the length value.
 * - AREA: length × width.
 * - VOLUME: length × width × height.
 * - TIME: the duration value (carried in the `quantity` field, labelled
 *   "Duration" for this method — see `fieldLabelOverrides`).
 *
 * In the "Enter Total" measurement mode, AREA/VOLUME use the entered
 * `totalMeasurement` instead of multiplying dimensions; every other method's
 * single input already is its total, so its formula is unchanged.
 *
 * Missing required measurements resolve to 0 (never silently to 1 for a
 * physical measurement — an AREA line with no width entered yet has no area,
 * not "1 unit" worth) so an incomplete line previews as £0 rather than a
 * misleadingly non-zero number.
 */
export function derivePricingQuantity(
  pricingMethodId: InvoiceTypeId,
  measurements: PricingMeasurements,
): number {
  // Left to right from 1, so the double is identical to multiplying the inputs directly (l × w × h).
  return pricingQuantityFactors(pricingMethodId, measurements).reduce((product, factor) => product * factor, 1);
}

/**
 * The exact AREA/VOLUME calculated from a line's dimensions, as decimal text ("3.5 × 2.25" → "7.875"), or null when
 * the method has no separate total or a dimension is missing or ≤ 0. Switching a line to Enter Total carries this
 * exact value over, so the switch never changes the price (TC-INV-024); the line schema uses it to recognise such a
 * carried-over total, the only one that may have more than 2 decimals.
 */
export function calculatedMeasurementText(
  pricingMethodId: InvoiceTypeId,
  dimensions: Pick<PricingMeasurements, 'length' | 'width' | 'height'>,
): string | null {
  if (!usesSeparateTotalMeasurement(pricingMethodId)) {
    return null;
  }
  const factors = pricingQuantityFactors(pricingMethodId, {
    quantity: null,
    weight: null,
    length: dimensions.length,
    width: dimensions.width,
    height: dimensions.height,
    measurementMode: 'calculate',
  });
  if (!factors.every((factor) => Number.isFinite(factor) && factor > 0)) {
    return null;
  }
  return decimalToText(multiplyDecimals(factors.map(decimalFromNumber)));
}

/**
 * The inputs whose product is the billable quantity (`derivePricingQuantity` is exactly their product): one
 * factor for most methods, `[length, width]` for AREA, `[length, width, height]` for VOLUME, and the entered total
 * in Enter Total mode. `calculateLineTotal` multiplies these with the unit price as exact decimals, so a line's
 * price never depends on binary rounding of an intermediate area or volume.
 */
export function pricingQuantityFactors(
  pricingMethodId: InvoiceTypeId,
  measurements: PricingMeasurements,
): number[] {
  const { calculationKind } = getInvoiceTypeDefinition(pricingMethodId);
  if (isDirectTotalMeasurement(pricingMethodId, measurements)) {
    // Enter Total: the entered value *is* the billable measurement — stale
    // length/width/height kept for switching back are never multiplied in.
    return [measurements.totalMeasurement ?? 0];
  }
  switch (calculationKind) {
    case 'weight':
      return [measurements.weight ?? 0];
    case 'length':
      return [measurements.length ?? 0];
    case 'area':
      return [measurements.length ?? 0, measurements.width ?? 0];
    case 'volume':
      return [measurements.length ?? 0, measurements.width ?? 0, measurements.height ?? 0];
    case 'time':
      return [measurements.quantity ?? 0];
    case 'quantityTimesPrice':
    default:
      return [measurements.quantity ?? 1];
  }
}
