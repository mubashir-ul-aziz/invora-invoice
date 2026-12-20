import { businessFormSchema, businessFormToProfileInput, businessToFormDefaults } from '../combinedForm';
import { SIGNATORY_TEXT_MAX_LENGTH } from '../signature';
import type { BusinessProfile } from '../types';

const profile: BusinessProfile = {
  id: 'default',
  businessName: 'Acme',
  logoUri: null,
  address: null,
  phone: null,
  email: null,
  website: null,
  currency: 'USD',
  taxId: null,
  signatureUri: 'file:///branding/signature-1.svg',
  stampUri: null,
  signatoryName: 'Ali Khan',
  signatoryTitle: null,
  businessCode: '483920',
  invoicePrefix: 'INV-',
  nextInvoiceNumber: 1,
  updatedAt: '',
};

describe('Edit Business form — signature fields', () => {
  it('seeds from the profile (null as empty text) and saves back, empty as null', () => {
    const defaults = businessToFormDefaults(profile, null);
    expect(defaults).toMatchObject({
      signatureUri: 'file:///branding/signature-1.svg',
      stampUri: '',
      signatoryName: 'Ali Khan',
      signatoryTitle: '',
    });

    const input = businessFormToProfileInput(businessFormSchema.parse({ ...defaults, signatoryName: '  Ali Khan  ' }));
    expect(input).toMatchObject({
      signatureUri: 'file:///branding/signature-1.svg',
      stampUri: null,
      signatoryName: 'Ali Khan',
      signatoryTitle: null,
    });
  });

  it('limits the name and title to one printed line', () => {
    const defaults = businessToFormDefaults(profile, null);
    const tooLong = 'x'.repeat(SIGNATORY_TEXT_MAX_LENGTH + 1);
    const result = businessFormSchema.safeParse({ ...defaults, signatoryName: tooLong, signatoryTitle: tooLong });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((issue) => issue.path.join('.'));
    expect(paths).toEqual(expect.arrayContaining(['signatoryName', 'signatoryTitle']));
    expect(businessFormSchema.safeParse({ ...defaults, signatoryName: 'x'.repeat(SIGNATORY_TEXT_MAX_LENGTH) }).success).toBe(true);
  });
});
