CREATE TYPE "public"."debt_order" AS ENUM('highest_rate', 'smallest_balance');--> statement-breakpoint
CREATE TABLE "debt_plans" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"extra_paise" bigint DEFAULT 0 NOT NULL,
	"order" "debt_order" DEFAULT 'highest_rate' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "debt_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "debts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"balance_paise" bigint NOT NULL,
	"rate_bps" integer NOT NULL,
	"monthly_paise" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debts_amounts" CHECK ("debts"."balance_paise" >= 0 and "debts"."monthly_paise" > 0 and "debts"."rate_bps" >= 0)
);
--> statement-breakpoint
ALTER TABLE "debts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"target_paise" bigint NOT NULL,
	"saved_paise" bigint DEFAULT 0 NOT NULL,
	"due_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goals_amounts" CHECK ("goals"."target_paise" > 0 and "goals"."saved_paise" >= 0)
);
--> statement-breakpoint
ALTER TABLE "goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "public_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"display_name" text NOT NULL,
	"show_amounts" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "public_profiles_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "public_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "debt_plans" ADD CONSTRAINT "debt_plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debts" ADD CONSTRAINT "debts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_profiles" ADD CONSTRAINT "public_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "debts_user_name" ON "debts" USING btree ("user_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "goals_user_name" ON "goals" USING btree ("user_id",lower("name"));