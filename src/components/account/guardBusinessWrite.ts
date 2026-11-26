import { isBusinessDataReadOnly } from '@/state/businessWriteGuard';
import { toast } from '@/state/toastStore';

export const READ_ONLY_MESSAGE = {
  title: 'Read-only while signed out',
  message: 'Your data is safe and still viewable. Sign in with Google (profile icon, top right) to make changes.',
};

/**
 * For action handlers (Delete, Cancel invoice, New invoice, Restore…): returns
 * true when the business data may be changed; otherwise explains why not with
 * a toast and returns false, so the action never starts. The business stores
 * enforce the same rule on their own (`assertBusinessWritable`).
 */
export function guardBusinessWrite(): boolean {
  if (!isBusinessDataReadOnly()) {
    return true;
  }
  toast.info(READ_ONLY_MESSAGE);
  return false;
}
