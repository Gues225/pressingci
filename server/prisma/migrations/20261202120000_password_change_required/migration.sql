-- Mandatory first-login password change for seeded/reset accounts.
ALTER TABLE "Employee" ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
