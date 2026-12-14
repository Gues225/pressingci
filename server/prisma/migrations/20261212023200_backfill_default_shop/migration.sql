-- Data migration for the multi-laverie feature. The application previously
-- managed exactly one shop, so every existing row belongs to it. The id is
-- fixed so the production seed can reuse the same default shop instead of
-- creating a second one on first boot.
INSERT INTO "Shop" ("id", "name", "active", "createdAt")
VALUES ('shop_principal', 'Pressing principal', true, CURRENT_TIMESTAMP);

-- ADMIN is the owner role and stays cross-shop (shopId NULL); every other
-- role is attached to the single shop that existed until now.
UPDATE "Employee" SET "shopId" = 'shop_principal' WHERE "role" <> 'ADMIN';

UPDATE "Client" SET "shopId" = 'shop_principal';
UPDATE "Article" SET "shopId" = 'shop_principal';
UPDATE "Order" SET "shopId" = 'shop_principal';
UPDATE "StockItem" SET "shopId" = 'shop_principal';
UPDATE "Expense" SET "shopId" = 'shop_principal';

-- Historical logs inherit the author's shop; owner actions stay unscoped
-- (NULL), which reads as "all shops" for an ADMIN.
UPDATE "ActivityLog"
SET "shopId" = (SELECT "Employee"."shopId" FROM "Employee" WHERE "Employee"."id" = "ActivityLog"."employeeId")
WHERE "employeeId" IS NOT NULL;