ALTER TABLE "moge"."shares" ADD COLUMN "shortCode" text;--> statement-breakpoint
ALTER TABLE "moge"."shares" ADD CONSTRAINT "shares_shortCode_unique" UNIQUE("shortCode");