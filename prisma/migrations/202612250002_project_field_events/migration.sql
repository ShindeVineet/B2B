CREATE TABLE "project_field_events" (
 "id" TEXT PRIMARY KEY,
 "project_id" TEXT NOT NULL REFERENCES "market_projects"("id") ON UPDATE CASCADE,
 "actor_id" TEXT NOT NULL REFERENCES "users"("id") ON UPDATE CASCADE,
 "kind" TEXT NOT NULL,
 "owner_id" TEXT,
 "interest" TEXT,
 "notes" TEXT,
 "follow_up" DATE,
 "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "project_field_events_project_id_created_at_idx" ON "project_field_events"("project_id","created_at");
