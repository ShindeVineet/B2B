ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "scouting_code" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "leads_scouting_code_key" ON "leads"("scouting_code") WHERE "scouting_code" IS NOT NULL;
