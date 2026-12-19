import { webcrypto } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPin, matchesPin } from './walletPin';

describe('wallet PIN', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('requires four digits and keeps leading zeros without storing the PIN', async () => {
    vi.stubGlobal('crypto', webcrypto);
    await expect(createPin('000')).rejects.toThrow(/four digits/i);
    await expect(createPin('123x')).rejects.toThrow(/four digits/i);
    const first = await createPin('0042');
    expect(first).not.toHaveProperty('pin');
    expect(first.hash).not.toBe('0042');
    expect((await createPin('0042')).hash).not.toBe(first.hash);
    expect(await matchesPin(first, '0042')).toBe(true);
    expect(await matchesPin(first, '0043')).toBe(false);
  });
});
