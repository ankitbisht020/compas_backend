CREATE TABLE "organiser_members" (
	"organiser_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text DEFAULT 'owner' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organiser_members_organiser_id_user_id_pk" PRIMARY KEY("organiser_id","user_id"),
	CONSTRAINT "organiser_members_userId_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "refund_rules" jsonb;--> statement-breakpoint
-- Departures get their own price; existing ones start at their trip's price.
ALTER TABLE "departures" ADD COLUMN "price" integer;--> statement-breakpoint
UPDATE "departures" SET "price" = "trips"."price" FROM "trips" WHERE "trips"."id" = "departures"."trip_id";--> statement-breakpoint
ALTER TABLE "departures" ALTER COLUMN "price" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "departures" ADD COLUMN "min_group" integer;--> statement-breakpoint
ALTER TABLE "departures" ADD COLUMN "bookings_close_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "departures" ADD COLUMN "published" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organisers" ADD COLUMN "business_type" text;--> statement-breakpoint
ALTER TABLE "organisers" ADD COLUMN "instagram" text;--> statement-breakpoint
ALTER TABLE "organisers" ADD COLUMN "trips_per_month" text;--> statement-breakpoint
ALTER TABLE "organisers" ADD COLUMN "custom_cancellation" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "organisers" ADD COLUMN "commission_free_until" date;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "nights" integer;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "age_min" integer;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "age_max" integer;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "refund_rules" jsonb;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "organiser_members" ADD CONSTRAINT "organiser_members_organiser_id_organisers_id_fk" FOREIGN KEY ("organiser_id") REFERENCES "public"."organisers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organiser_members" ADD CONSTRAINT "organiser_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;