CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" text NOT NULL,
	"booking_id" text,
	"user_id" uuid,
	"author_name" text NOT NULL,
	"author_city" text,
	"rating" integer NOT NULL,
	"body" text,
	"trip_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviews_bookingId_unique" UNIQUE("booking_id")
);
--> statement-breakpoint
CREATE TABLE "saved_travellers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"gender" text NOT NULL,
	"dob" date NOT NULL,
	"phone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trip_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" text NOT NULL,
	"path" text NOT NULL,
	"position" integer NOT NULL,
	"caption" text,
	"credit" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "departures" ADD COLUMN "leader_name" text;--> statement-breakpoint
ALTER TABLE "departures" ADD COLUMN "leader_phone" text;--> statement-breakpoint
ALTER TABLE "departures" ADD COLUMN "group_chat_url" text;--> statement-breakpoint
ALTER TABLE "organisers" ADD COLUMN "based_in" text;--> statement-breakpoint
ALTER TABLE "organisers" ADD COLUMN "about" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_travellers" ADD CONSTRAINT "saved_travellers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_photos" ADD CONSTRAINT "trip_photos_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reviews_trip_id_created_at_index" ON "reviews" USING btree ("trip_id","created_at");--> statement-breakpoint
CREATE INDEX "saved_travellers_user_id_index" ON "saved_travellers" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "trip_photos_trip_id_position_index" ON "trip_photos" USING btree ("trip_id","position");--> statement-breakpoint
ALTER TABLE "trips" DROP COLUMN "rating";--> statement-breakpoint
ALTER TABLE "trips" DROP COLUMN "review_count";--> statement-breakpoint
ALTER TABLE "trips" DROP COLUMN "photo_count";