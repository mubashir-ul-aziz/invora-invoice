import { getPlanConfig, type PlanId } from './plans';

/** Whether `plan` may use an invoice pricing method. Every plan currently gets every method. */
export function canUsePricingMethod(plan: PlanId, pricingMethodId: string): boolean {
  const allowed = getPlanConfig(plan).allowedPricingMethods;
  return allowed === 'all' || allowed.includes(pricingMethodId);
}
