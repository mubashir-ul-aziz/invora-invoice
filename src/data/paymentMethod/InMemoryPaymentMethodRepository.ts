import type { PaymentMethod, PaymentMethodInput } from '@/domain/paymentMethod/types';

import { BusinessNotSetUpError, type PaymentMethodRepository } from './PaymentMethodRepository';

/** Test/preview implementation with the same rules as `SqlitePaymentMethodRepository`: one default, saved order. */
export class InMemoryPaymentMethodRepository implements PaymentMethodRepository {
  private methods: PaymentMethod[] = [];
  private counter = 0;

  /** `hasBusiness = false` behaves like a device where the business details were never saved. */
  constructor(
    seed: PaymentMethod[] = [],
    private readonly hasBusiness: () => boolean = () => true,
  ) {
    this.methods = seed.map((method) => ({ ...method }));
  }

  async list(): Promise<PaymentMethod[]> {
    return [...this.methods].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt)).map((m) => ({ ...m }));
  }

  async create(input: PaymentMethodInput): Promise<PaymentMethod> {
    if (!this.hasBusiness()) {
      throw new BusinessNotSetUpError();
    }
    const now = new Date().toISOString();
    if (input.isDefault) {
      this.methods = this.methods.map((m) => ({ ...m, isDefault: false }));
    }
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

  async update(id: string, input: PaymentMethodInput): Promise<PaymentMethod> {
    const existing = this.methods.find((m) => m.id === id);
    if (!existing) {
      throw new Error(`Payment method not found: ${id}`);
    }
    this.methods = this.methods.map((m) => {
      if (m.id === id) return { ...m, ...input, updatedAt: new Date().toISOString() };
      return input.isDefault ? { ...m, isDefault: false } : m;
    });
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
