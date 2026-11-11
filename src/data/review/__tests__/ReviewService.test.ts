import { getPlayStoreUrls, REVIEW_PROMPT_SHARE_THRESHOLD } from '@/domain/review/reviewPolicy';

import { InMemoryReviewRepository } from '../InMemoryReviewRepository';
import { ReviewService } from '../ReviewService';
import type { StoreReviewClient } from '../StoreReviewClient';

function fakeStoreReview(available = true): StoreReviewClient & { requests: number } {
  const client = {
    requests: 0,
    isAvailable: async () => available,
    requestReview: async () => {
      client.requests += 1;
    },
  };
  return client;
}

function fakeLinking(openable: (url: string) => boolean = () => true) {
  const opened: string[] = [];
  return {
    opened,
    canOpenURL: async (url: string) => openable(url),
    openURL: async (url: string) => {
      opened.push(url);
    },
  };
}

function makeService(options: { available?: boolean; repo?: InMemoryReviewRepository; linking?: ReturnType<typeof fakeLinking> } = {}) {
  const repository = options.repo ?? new InMemoryReviewRepository();
  const storeReview = fakeStoreReview(options.available ?? true);
  const linking = options.linking ?? fakeLinking();
  const service = new ReviewService({
    repository,
    storeReview,
    storeUrls: getPlayStoreUrls('com.metriqo.invoice'),
    linking,
  });
  return { service, repository, storeReview, linking };
}

describe('ReviewService.onInvoiceShared', () => {
  it('requests the native review once, after several shares, and never again', async () => {
    const { service, storeReview, repository } = makeService();
    for (let i = 1; i < REVIEW_PROMPT_SHARE_THRESHOLD; i += 1) {
      await service.onInvoiceShared();
    }
    expect(storeReview.requests).toBe(0);

    await service.onInvoiceShared();
    expect(storeReview.requests).toBe(1);
    expect(repository.state.promptedAt).not.toBeNull();

    for (let i = 0; i < 10; i += 1) {
      await service.onInvoiceShared();
    }
    expect(storeReview.requests).toBe(1);
  });

  it('does nothing when the native review API is unavailable (and can try on a later share)', async () => {
    const repo = new InMemoryReviewRepository({ shareCount: REVIEW_PROMPT_SHARE_THRESHOLD });
    const { service, storeReview } = makeService({ available: false, repo });
    await service.onInvoiceShared();
    expect(storeReview.requests).toBe(0);
    expect(repo.state.promptedAt).toBeNull();
  });
});

describe('ReviewService.openStoreListing', () => {
  it('opens the Play Store app', async () => {
    const { service, linking } = makeService();
    await expect(service.openStoreListing()).resolves.toBe(true);
    expect(linking.opened).toEqual(['market://details?id=com.metriqo.invoice']);
  });

  it('falls back to the web listing when the Play Store app is missing', async () => {
    const linking = fakeLinking((url) => !url.startsWith('market://'));
    const { service } = makeService({ linking });
    await expect(service.openStoreListing()).resolves.toBe(true);
    expect(linking.opened).toEqual(['https://play.google.com/store/apps/details?id=com.metriqo.invoice']);
  });
});
