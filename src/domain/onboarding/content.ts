import type { Feather } from '@expo/vector-icons';

type FeatherName = keyof typeof Feather.glyphMap;

export interface OnboardingSlide {
  key: string;
  icon: FeatherName;
  title: string;
  body: string;
}

/** The three first-run welcome screens. Short, plain English for every age group. */
export const ONBOARDING_SLIDES: readonly OnboardingSlide[] = [
  {
    key: 'welcome',
    icon: 'file-text',
    title: 'Welcome to Metriqo',
    body: 'Create invoices easily, right on your phone.',
  },
  {
    key: 'first-invoice',
    icon: 'edit-3',
    title: 'Create Your First Invoice',
    body: 'Add a customer, add your items, and save. Metriqo adds up the totals for you.',
  },
  {
    key: 'share-manage',
    icon: 'share-2',
    title: 'Share & Manage',
    body: 'Share invoices as PDF, keep track of payments, and work without internet.',
  },
];

export interface GuideStep {
  key: string;
  icon: FeatherName;
  title: string;
  body: string;
}

/** "How to Use Metriqo": the four steps of a first invoice, using the app's real button names. */
export const FIRST_INVOICE_STEPS: readonly GuideStep[] = [
  {
    key: 'customer',
    icon: 'user-plus',
    title: 'Add a customer',
    body: 'On the Dashboard, tap "New Invoice". Pick a customer from the list, or tap "Add customer" to add a new one.',
  },
  {
    key: 'items',
    icon: 'list',
    title: 'Add invoice items',
    body: 'Tap "Add Line Item" and choose what you sold. Add as many items as you need, then tap "Continue to review".',
  },
  {
    key: 'save',
    icon: 'check-circle',
    title: 'Save the invoice',
    body: 'Check the dates and totals, then tap "Save & Issue Invoice".',
  },
  {
    key: 'share',
    icon: 'share-2',
    title: 'Share the PDF',
    body: 'On the invoice, tap "Share PDF" and choose WhatsApp, email, or any other app.',
  },
];
