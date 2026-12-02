-- Office address and delivery addresses are kept apart.
--   Address.kind  = 'office'   → the business address given at sign-up (billing / invoice "Bill to"); never offered at checkout
--                 = 'delivery' → the customer's delivery address book (filled at checkout, reused on later orders)
--   Order.billingAddress = copy of the office address at the time of the order.
ALTER TABLE "Address" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'delivery';
ALTER TABLE "Order" ADD COLUMN "billingAddress" JSONB;

-- Existing retail / business accounts: the "Store" address created at sign-up becomes their office address
-- (the first "Store" address per account). Addresses they added themselves at checkout stay delivery addresses.
UPDATE "Address" SET "kind" = 'office', "isDefault" = false
WHERE "id" IN (
  SELECT DISTINCT ON (a."userId") a."id"
  FROM "Address" a JOIN "User" u ON u."id" = a."userId"
  WHERE u."type" = 'retailer' AND a."label" = 'Store'
  ORDER BY a."userId", a."id"
);

-- Make sure every customer who still has delivery addresses has one default.
UPDATE "Address" SET "isDefault" = true
WHERE "id" IN (
  SELECT DISTINCT ON ("userId") "id" FROM "Address"
  WHERE "kind" = 'delivery'
    AND "userId" NOT IN (SELECT "userId" FROM "Address" WHERE "kind" = 'delivery' AND "isDefault" = true)
  ORDER BY "userId", "id"
);
