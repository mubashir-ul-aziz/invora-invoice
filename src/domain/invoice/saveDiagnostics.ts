/**
 * Diagnostics for unexpected invoice save failures (QA BUG-01 / BUG-13).
 *
 * The save screen used to discard the error, so the one unexplained
 * "Couldn't save" seen in QA left nothing to investigate. Failures are now
 * logged with the step that failed and the error's type and message only.
 * The invoice, its lines, the customer, notes and amounts are never logged.
 *
 * Logged in release builds too (on Android it reaches `adb logcat`), so a
 * device test can capture the cause. The output is a single short line.
 */

/** Which step of saving an invoice failed. */
export type InvoiceSaveStage =
  | 'limits'
  | 'entitlement'
  | 'reserve-number'
  | 'load-business'
  | 'insert'
  | 'update'
  | 'after-save';

const MAX_LOG_LENGTH = 300;

/**
 * Drizzle's query errors read "Failed query: <sql>\nparams: <values>". The SQL uses `?` placeholders, but the
 * params are the row's real values (customer name, notes, amounts), so everything from "params:" on is dropped.
 */
function scrub(message: string): string {
  return message.split(/\bparams:/i)[0].replace(/\s+/g, ' ').trim();
}

/** `"TypeError: x is undefined"` for an `Error` (plus its cause, if any); just the value's type otherwise. */
export function describeSaveError(error: unknown): string {
  if (!(error instanceof Error)) {
    return `non-Error value (${typeof error})`;
  }
  const cause = (error as { cause?: unknown }).cause;
  const causeText = cause instanceof Error ? ` | cause ${cause.name}: ${scrub(cause.message)}` : '';
  return `${error.name}: ${scrub(error.message)}${causeText}`.slice(0, MAX_LOG_LENGTH);
}

export function logInvoiceSaveFailure(stage: InvoiceSaveStage, error: unknown): void {
  // eslint-disable-next-line no-console
  console.warn(`[InvoiceSave] failed at ${stage}: ${describeSaveError(error)}`);
}
