import { Platform, Share } from 'react-native';

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  writeAsStringAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import type { BusinessCard } from '@/domain/businessCard/types';

import { shareBusinessCard, vCardFileName } from '../shareBusinessCard';

const card: BusinessCard = {
  id: 'biz_1',
  businessName: 'Acme Co',
  ownerName: 'Jane Doe',
  logoUri: null,
  phone: '+15551234567',
  email: null,
  website: null,
  address: null,
  currency: 'USD',
  taxId: null,
  shareSlug: 'abc123',
  socialLinks: [],
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function setOS(os: string) {
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
}

describe('shareBusinessCard (M-24)', () => {
  const originalOS = Platform.OS;
  let shareSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
  });
  afterEach(() => {
    setOS(originalOS);
    shareSpy.mockRestore();
  });

  it('names the file after the business, with only safe characters', () => {
    expect(vCardFileName(card)).toBe('Acme_Co.vcf');
    expect(vCardFileName({ ...card, businessName: '../../etc' })).toBe('etc.vcf');
    expect(vCardFileName({ ...card, businessName: '' })).toBe('contact.vcf');
  });

  it('iOS: one share sheet with the text and the .vcf file, and no metriqo:// link', async () => {
    setOS('ios');
    await shareBusinessCard(card);

    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      'file:///cache/Acme_Co.vcf',
      expect.stringContaining('BEGIN:VCARD'),
    );
    expect(Share.share).toHaveBeenCalledWith({
      message: 'Acme Co\nJane Doe\nPhone: +15551234567',
      url: 'file:///cache/Acme_Co.vcf',
      title: 'Acme Co',
    });
  });

  it('Android: shares the .vcf file as a contact', async () => {
    setOS('android');
    await shareBusinessCard(card);

    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/Acme_Co.vcf', {
      mimeType: 'text/x-vcard',
      UTI: 'public.vcard',
      dialogTitle: 'Acme Co',
    });
    expect(Share.share).not.toHaveBeenCalled();
  });

  it('web: text only, no file', async () => {
    setOS('web');
    await shareBusinessCard(card);

    expect(FileSystem.writeAsStringAsync).not.toHaveBeenCalled();
    expect(Share.share).toHaveBeenCalledWith({ message: 'Acme Co\nJane Doe\nPhone: +15551234567', title: 'Acme Co' });
  });
});
