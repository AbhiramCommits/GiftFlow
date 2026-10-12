import { z } from 'zod';

export const recipientSchema = z.object({
  recipientName: z.string().min(1, 'Recipient name is required').max(200),
  recipientEmail: z.string().min(1, 'Recipient email is required').email('Enter a valid email'),
});

export const occasionSchema = z.object({
  occasion: z.string().min(1, 'Pick an occasion').max(100),
});

export const itemsSchema = z.object({
  items: z
    .array(
      z.object({
        sku: z.string().min(1),
        name: z.string().min(1),
        qty: z.number().int().positive().max(99),
        priceCents: z.number().int().nonnegative(),
      }),
    )
    .min(1, 'Add at least one item'),
});

export const createOrderSchema = recipientSchema.merge(occasionSchema).merge(itemsSchema);
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const issueSchema = z.object({
  text: z.string().min(3, 'Tell us a little more').max(4000),
});
export type IssueInput = z.infer<typeof issueSchema>;

export const overrideSchema = z.object({
  decision: z.string().min(1, 'Choose a decision'),
  note: z.string().min(1, 'Add a short note').max(2000),
});
export type OverrideInput = z.infer<typeof overrideSchema>;

export const OCCASIONS = [
  'birthday',
  'anniversary',
  'thank you',
  'congratulations',
  'get well',
  'holiday',
] as const;

export const CATALOG = [
  { sku: 'GFT-COFFEE', name: 'Artisan Coffee Sampler', priceCents: 3499 },
  { sku: 'GFT-CANDLE', name: 'Soy Candle Trio', priceCents: 2899 },
  { sku: 'GFT-CHOC', name: 'Belgian Chocolate Box', priceCents: 4599 },
  { sku: 'GFT-PLANT', name: 'Potted Succulent', priceCents: 1999 },
  { sku: 'GFT-BOOK', name: 'Bestseller Book Bundle', priceCents: 5299 },
] as const;
