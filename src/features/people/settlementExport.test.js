import { describe, expect, it } from 'vitest';
import { formatINR } from '../expenses/money';
import { createSettlementImageSvg } from './settlementExport';

describe('settlement image export', () => {
  it('creates an image containing the net amount and escaped transaction details', () => {
    const svg = createSettlementImageSvg('Alex <Friend>', 500, [{
      title: 'Lunch & snacks',
      date: '2026-01-02',
      amountPaise: 500,
    }]);

    expect(svg).toContain('Alex &lt;Friend&gt; owes you');
    expect(svg).toContain('Net outstanding');
    expect(svg).toContain('Lunch &amp; snacks');
    expect(svg).toContain('They owe you');
    expect(svg).toContain(formatINR(500));
  });
});
