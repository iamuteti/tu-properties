-- Marks the organizations the daily demo reset may delete and rebuild.
ALTER TABLE "organizations" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;
