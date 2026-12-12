/**
 * Empty strip kept free at the bottom of every PDF page for the "Page N of M"
 * label that `stampPageNumbers` draws afterwards. `expo-print` prints with
 * zero page margins (the body's own margin only applies to the first and last
 * page), so without this a full page's last table row would run straight
 * into the label. Left/right stay at zero; the top has its own small margin
 * (`PDF_PAGE_TOP_MARGIN` below).
 *
 * Applied twice because the two platforms honour different mechanisms: as a
 * CSS `@page` bottom margin (Android's Chromium print) and as expo-print's
 * native `margins.bottom` (iOS). The value is deliberately a little taller
 * than the label needs (label top sits ~19pt above the page bottom), so it
 * still clears even if a CSS px renders slightly under 1pt.
 */
export const PDF_FOOTER_RESERVE = 28;

/**
 * Empty strip at the top of every PDF page, so a page that continues the
 * invoice (page 2 onwards) doesn't start right against the paper's top edge.
 * Applied the same two ways as `PDF_FOOTER_RESERVE`: a CSS `@page` top margin
 * (Android) and expo-print's native `margins.top` (iOS). The body's own top
 * margin is reduced by this amount, so page 1 keeps the same top spacing.
 */
export const PDF_PAGE_TOP_MARGIN = 24;
