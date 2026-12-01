-- Admin "Out of stock" switch on a product: it stays visible in the store but can't be added to the cart.
-- (A product whose live stock is 0 across every warehouse is treated as out of stock too — that is worked out, not stored.)
-- Defaults to false, so existing products are unchanged.
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "outOfStock" BOOLEAN NOT NULL DEFAULT false;
