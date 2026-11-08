/** The monthly-limit upgrade prompt, so the Pricing banner and the limit modal read the same. */
export interface UpgradeReasonCopy {
  title: string;
  message: string;
}

export function describeInvoiceLimitReached(limit?: number | null): UpgradeReasonCopy {
  return {
    title: 'Monthly invoice limit reached',
    message:
      limit != null
        ? `Your plan includes ${limit} invoices a month. Upgrade to create more — your existing invoices are safe.`
        : 'Upgrade to create more invoices this month — your existing invoices are safe.',
  };
}
