import { EMPTY_BUSINESS_PROFILE_INPUT, type BusinessProfile, type BusinessProfileInput } from './types';

/**
 * Test-only: a saved, valid business profile. Creating an invoice requires
 * one (see `useRequireBusinessProfile`), so tests of invoice-creation flows
 * seed this — via `repository.saveProfile(VALID_BUSINESS_PROFILE_INPUT)` for
 * an injected in-memory repository, or by setting `VALID_BUSINESS_PROFILE`
 * on the real `useBusinessProfileStore`.
 */
export const VALID_BUSINESS_PROFILE_INPUT: BusinessProfileInput = {
  ...EMPTY_BUSINESS_PROFILE_INPUT,
  businessName: 'Acme Studio',
};

export const VALID_BUSINESS_PROFILE: BusinessProfile = {
  ...VALID_BUSINESS_PROFILE_INPUT,
  id: 'biz_test',
  nextInvoiceNumber: 1,
  businessCode: '123456',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
