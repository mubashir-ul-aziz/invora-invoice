import { isActiveLimitReached, withoutHiddenActive, type PaymentMethod, type PaymentMethodInput } from '@/domain/paymentMethod/types';

import { ActivePaymentMethodLimitError, BusinessNotSetUpError, type PaymentMethodRepository } from './PaymentMethodRepository';

/** Test/preview implementation with the same rules as `SqlitePaymentMethodRepository`: the active limit, saved order. */
export class InMemoryPaymentMethodRepository implements PaymentMethodRepository {
  private methods: PaymentMethod[] = [];
  private counter = 0;

  /** `hasBusiness = false` behaves like a device where the business details were never saved. */
  constructor(
    seed: PaymentMethod[] = [],
    private readonly hasBusiness: () => boolean = () => true,
  ) {
    this.methods = seed.map((method) => withoutHiddenActive({ ...method }));
  }

  async list(): Promise<PaymentMethod[]> {
    return [...this.methods].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt)).map((m) => ({ ...m }));
  }

  async create(rawInput: PaymentMethodInput): Promise<PaymentMethod> {
    const input = withoutHiddenActive(rawInput);
    if (!this.hasBusiness()) {
      throw new BusinessNotSetUpError();
    }
    if (input.isDefault && isActiveLimitReached(this.methods, null)) {
      throw new ActivePaymentMethodLimitError();
    }
    const now = new Date().toISOString();
    const method: PaymentMethod = {
      ...input,
      id: `pm_mem_${++this.counter}`,
      sortOrder: this.methods.reduce((max, m) => Math.max(max, m.sortOrder + 1), 0),
      createdAt: now,
      updatedAt: now,
    };
    this.methods.push(method);
    return { ...method };
  }

  async update(id: string, rawInput: PaymentMethodInput): Promise<PaymentMethod> {
    const input = withoutHiddenActive(rawInput);
    const existing = this.methods.find((m) => m.id === id);
    if (!existing) {
      throw new Error(`Payment method not found: ${id}`);
    }
    if (input.isDefault && isActiveLimitReached(this.methods, id)) {
      throw new ActivePaymentMethodLimitError();
    }
    this.methods = this.methods.map((m) => (m.id === id ? { ...m, ...input, updatedAt: new Date().toISOString() } : m));
    return { ...this.methods.find((m) => m.id === id)! };
  }

  async delete(id: string): Promise<void> {
    this.methods = this.methods.filter((m) => m.id !== id);
  }

  async reorder(orderedIds: string[]): Promise<PaymentMethod[]> {
    const position = new Map(orderedIds.map((id, index) => [id, index]));
    this.methods = this.methods.map((m) => (position.has(m.id) ? { ...m, sortOrder: position.get(m.id)! } : m));
    return this.list();
  }
}
