/** Prices the shop charges. The browser sends only what was picked and how many. */
export const CATALOG: Record<string, { name: string; priceCents: number }> = {
  'GFT-COFFEE': { name: 'Artisan Coffee Sampler', priceCents: 3499 },
  'GFT-CANDLE': { name: 'Soy Candle Trio', priceCents: 2899 },
  'GFT-CHOC': { name: 'Belgian Chocolate Box', priceCents: 4599 },
  'GFT-PLANT': { name: 'Potted Succulent', priceCents: 1999 },
  'GFT-BOOK': { name: 'Bestseller Book Bundle', priceCents: 5299 },
};
