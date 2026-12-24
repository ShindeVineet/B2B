CREATE TABLE IF NOT EXISTS "market_localities" (
  "id" TEXT NOT NULL,
  "external_key" TEXT,
  "name" TEXT NOT NULL,
  "city" TEXT NOT NULL DEFAULT 'Bengaluru',
  "pin_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "centroid_lat" DOUBLE PRECISION NOT NULL,
  "centroid_lng" DOUBLE PRECISION NOT NULL,
  "geojson_bounds" JSONB,
  "avg_price_sqft" INTEGER,
  "cagr_3y" DOUBLE PRECISION,
  "livability" JSONB,
  "source" TEXT NOT NULL DEFAULT 'manual',
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "market_localities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "market_localities_external_key_key"
  ON "market_localities"("external_key") WHERE "external_key" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "market_localities_city_name_idx"
  ON "market_localities"("city", "name");

CREATE TABLE IF NOT EXISTS "market_projects" (
  "id" TEXT NOT NULL,
  "external_key" TEXT,
  "name" TEXT NOT NULL,
  "builder_name" TEXT,
  "stage" TEXT NOT NULL,
  "lat" DOUBLE PRECISION NOT NULL,
  "lng" DOUBLE PRECISION NOT NULL,
  "pin_code" TEXT,
  "locality_id" TEXT,
  "price_sqft_min" INTEGER,
  "price_sqft_max" INTEGER,
  "units_count" INTEGER,
  "handover_label" TEXT,
  "source" TEXT NOT NULL DEFAULT 'manual',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "assigned_to_id" TEXT,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "market_projects_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "market_projects_external_key_key"
  ON "market_projects"("external_key") WHERE "external_key" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "market_projects_pin_code_idx"
  ON "market_projects"("pin_code");
CREATE INDEX IF NOT EXISTS "market_projects_stage_active_idx"
  ON "market_projects"("stage", "active");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'market_projects_locality_id_fkey'
  ) THEN
    ALTER TABLE "market_projects"
      ADD CONSTRAINT "market_projects_locality_id_fkey"
      FOREIGN KEY ("locality_id") REFERENCES "market_localities"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "market_project_id" TEXT;
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "market_context" JSONB;

CREATE INDEX IF NOT EXISTS "leads_market_project_id_idx"
  ON "leads"("market_project_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'leads_market_project_id_fkey'
  ) THEN
    ALTER TABLE "leads"
      ADD CONSTRAINT "leads_market_project_id_fkey"
      FOREIGN KEY ("market_project_id") REFERENCES "market_projects"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
