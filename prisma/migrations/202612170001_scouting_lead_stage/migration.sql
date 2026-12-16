ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "is_scouted" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "leads_is_scouted_idx" ON "leads"("is_scouted");
