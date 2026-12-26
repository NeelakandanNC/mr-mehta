CREATE TABLE "daily_usage" (
	"day" date NOT NULL,
	"who" text NOT NULL,
	"kind" text NOT NULL,
	"used" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "daily_usage_day_who_kind_pk" PRIMARY KEY("day","who","kind")
);
--> statement-breakpoint
ALTER TABLE "daily_usage" ENABLE ROW LEVEL SECURITY;