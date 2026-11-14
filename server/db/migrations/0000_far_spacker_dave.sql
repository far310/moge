CREATE SCHEMA "moge";
--> statement-breakpoint
CREATE TABLE "moge"."ai_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" uuid NOT NULL,
	"day" text NOT NULL,
	"task" text NOT NULL,
	"status" text DEFAULT 'reserved' NOT NULL,
	"reservedTokens" integer NOT NULL,
	"tokens" integer DEFAULT 0 NOT NULL,
	"reservedCost" text DEFAULT '0' NOT NULL,
	"cost" text DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ownerId" uuid NOT NULL,
	"documentId" uuid NOT NULL,
	"path" text NOT NULL,
	"size" integer NOT NULL,
	"mime" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"target" text NOT NULL,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."claims" (
	"userId" uuid NOT NULL,
	"localId" text NOT NULL,
	"hash" text NOT NULL,
	"documentId" uuid NOT NULL,
	CONSTRAINT "claims_userId_localId_pk" PRIMARY KEY("userId","localId")
);
--> statement-breakpoint
CREATE TABLE "moge"."configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"value" jsonb NOT NULL,
	"tested" boolean DEFAULT false NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ownerId" uuid NOT NULL,
	"resume" jsonb NOT NULL,
	"ystate" "bytea",
	"revision" integer DEFAULT 1 NOT NULL,
	"epoch" integer DEFAULT 1 NOT NULL,
	"bytes" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."event_totals" (
	"documentId" uuid NOT NULL,
	"day" text NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"downloads" integer DEFAULT 0 NOT NULL,
	"visitors" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "event_totals_documentId_day_pk" PRIMARY KEY("documentId","day")
);
--> statement-breakpoint
CREATE TABLE "moge"."events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"documentId" uuid NOT NULL,
	"kind" text NOT NULL,
	"visitor" text NOT NULL,
	"source" text NOT NULL,
	"day" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."leases" (
	"documentId" uuid PRIMARY KEY NOT NULL,
	"userId" uuid NOT NULL,
	"token" text NOT NULL,
	"epoch" integer NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."nonces" (
	"id" text PRIMARY KEY NOT NULL,
	"nonce" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" uuid NOT NULL,
	"wallet" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"payment" jsonb NOT NULL,
	"txHash" text,
	"chainId" integer NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" uuid NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"documentId" uuid NOT NULL,
	"token" text NOT NULL,
	"mode" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"pdf" boolean DEFAULT false NOT NULL,
	"snapshot" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shares_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "moge"."templates" (
	"id" text PRIMARY KEY NOT NULL,
	"draft" jsonb NOT NULL,
	"published" jsonb,
	"active" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."template_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"templateId" text NOT NULL,
	"value" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."document_updates" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "moge"."document_updates_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"documentId" uuid NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet" text NOT NULL,
	"vip" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_wallet_unique" UNIQUE("wallet")
);
--> statement-breakpoint
CREATE TABLE "moge"."versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"documentId" uuid NOT NULL,
	"resume" jsonb NOT NULL,
	"ystate" "bytea",
	"label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "moge"."ai_jobs" ADD CONSTRAINT "ai_jobs_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "moge"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."assets" ADD CONSTRAINT "assets_ownerId_users_id_fk" FOREIGN KEY ("ownerId") REFERENCES "moge"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."assets" ADD CONSTRAINT "assets_documentId_documents_id_fk" FOREIGN KEY ("documentId") REFERENCES "moge"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."claims" ADD CONSTRAINT "claims_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "moge"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."claims" ADD CONSTRAINT "claims_documentId_documents_id_fk" FOREIGN KEY ("documentId") REFERENCES "moge"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."documents" ADD CONSTRAINT "documents_ownerId_users_id_fk" FOREIGN KEY ("ownerId") REFERENCES "moge"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."event_totals" ADD CONSTRAINT "event_totals_documentId_documents_id_fk" FOREIGN KEY ("documentId") REFERENCES "moge"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."events" ADD CONSTRAINT "events_documentId_documents_id_fk" FOREIGN KEY ("documentId") REFERENCES "moge"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."leases" ADD CONSTRAINT "leases_documentId_documents_id_fk" FOREIGN KEY ("documentId") REFERENCES "moge"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."leases" ADD CONSTRAINT "leases_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "moge"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."orders" ADD CONSTRAINT "orders_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "moge"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."sessions" ADD CONSTRAINT "sessions_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "moge"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."shares" ADD CONSTRAINT "shares_documentId_documents_id_fk" FOREIGN KEY ("documentId") REFERENCES "moge"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."document_updates" ADD CONSTRAINT "document_updates_documentId_documents_id_fk" FOREIGN KEY ("documentId") REFERENCES "moge"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."versions" ADD CONSTRAINT "versions_documentId_documents_id_fk" FOREIGN KEY ("documentId") REFERENCES "moge"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documents_owner" ON "moge"."documents" USING btree ("ownerId");--> statement-breakpoint
CREATE UNIQUE INDEX "order_transaction" ON "moge"."orders" USING btree ("chainId","txHash");--> statement-breakpoint
CREATE UNIQUE INDEX "share_document_mode" ON "moge"."shares" USING btree ("documentId","mode");