CREATE TABLE "scouting_territories" (
  "code" TEXT PRIMARY KEY,
  "owner_id" TEXT NOT NULL REFERENCES "users"("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "assigned_by" TEXT NOT NULL,
  "updated_at" TIMESTAMP(3) NOT NULL
);
