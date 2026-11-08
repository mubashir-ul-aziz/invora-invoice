import { INVOICE_TYPE_IDS } from '@/domain/invoiceType/invoiceTypeRegistry';

import { canUsePricingMethod } from '../customerAccess';
import { PLAN_ORDER } from '../plans';

describe('canUsePricingMethod', () => {
  it('leaves every existing pricing method available on every plan', () => {
    for (const plan of PLAN_ORDER) {
      for (const methodId of INVOICE_TYPE_IDS) {
        expect(canUsePricingMethod(plan, methodId)).toBe(true);
      }
    }
  });
});
