CREATE TABLE "moge"."community_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"templateId" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"reason" text NOT NULL,
	"resolved" boolean DEFAULT false NOT NULL,
	"resolution" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."community_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"authorId" uuid NOT NULL,
	"sourceDocumentId" uuid,
	"draft" jsonb NOT NULL,
	"draftRevision" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"submittedRevision" integer,
	"reviewReason" text DEFAULT '' NOT NULL,
	"publishedVersion" uuid,
	"active" boolean DEFAULT false NOT NULL,
	"firstPublishedAt" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."community_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"templateId" uuid NOT NULL,
	"revision" integer NOT NULL,
	"value" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."credit_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"balance" bigint NOT NULL,
	"settlementId" uuid,
	"templateId" uuid,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_nonnegative_balance" CHECK ("moge"."credit_ledger"."balance" >= 0)
);
--> statement-breakpoint
CREATE TABLE "moge"."request_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"resetsAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moge"."request_results" (
	"userId" uuid NOT NULL,
	"key" text NOT NULL,
	"fingerprint" text NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_results_userId_key_pk" PRIMARY KEY("userId","key")
);
--> statement-breakpoint
CREATE TABLE "moge"."template_unlocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" uuid NOT NULL,
	"templateId" uuid NOT NULL,
	"versionId" uuid NOT NULL,
	"documentId" uuid NOT NULL,
	"price" integer NOT NULL,
	"settlement" text NOT NULL,
	"valid" boolean DEFAULT true NOT NULL,
	"exclusionReason" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "moge"."documents" ADD COLUMN "sourceTemplate" text;--> statement-breakpoint
ALTER TABLE "moge"."documents" ADD COLUMN "sourceVersion" text;--> statement-breakpoint
ALTER TABLE "moge"."documents" ADD COLUMN "sourceKind" text;--> statement-breakpoint
ALTER TABLE "moge"."users" ADD COLUMN "nickname" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "moge"."users" ADD COLUMN "credits" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "moge"."users" ADD COLUMN "creditGranted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "moge"."users" ADD COLUMN "acquisitionPaused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "moge"."users" ADD COLUMN "submissionPaused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "moge"."users" ADD COLUMN "restrictionReason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "moge"."community_reports" ADD CONSTRAINT "community_reports_templateId_community_templates_id_fk" FOREIGN KEY ("templateId") REFERENCES "moge"."community_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."community_reports" ADD CONSTRAINT "community_reports_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "moge"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."community_templates" ADD CONSTRAINT "community_templates_authorId_users_id_fk" FOREIGN KEY ("authorId") REFERENCES "moge"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."community_templates" ADD CONSTRAINT "community_templates_sourceDocumentId_documents_id_fk" FOREIGN KEY ("sourceDocumentId") REFERENCES "moge"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."community_versions" ADD CONSTRAINT "community_versions_templateId_community_templates_id_fk" FOREIGN KEY ("templateId") REFERENCES "moge"."community_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."credit_ledger" ADD CONSTRAINT "credit_ledger_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "moge"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."credit_ledger" ADD CONSTRAINT "credit_ledger_settlementId_template_unlocks_id_fk" FOREIGN KEY ("settlementId") REFERENCES "moge"."template_unlocks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."credit_ledger" ADD CONSTRAINT "credit_ledger_templateId_community_templates_id_fk" FOREIGN KEY ("templateId") REFERENCES "moge"."community_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."request_results" ADD CONSTRAINT "request_results_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "moge"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."template_unlocks" ADD CONSTRAINT "template_unlocks_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "moge"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."template_unlocks" ADD CONSTRAINT "template_unlocks_templateId_community_templates_id_fk" FOREIGN KEY ("templateId") REFERENCES "moge"."community_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."template_unlocks" ADD CONSTRAINT "template_unlocks_versionId_community_versions_id_fk" FOREIGN KEY ("versionId") REFERENCES "moge"."community_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moge"."template_unlocks" ADD CONSTRAINT "template_unlocks_documentId_documents_id_fk" FOREIGN KEY ("documentId") REFERENCES "moge"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_author" ON "moge"."community_templates" USING btree ("authorId");--> statement-breakpoint
CREATE UNIQUE INDEX "community_version_revision" ON "moge"."community_versions" USING btree ("templateId","revision");--> statement-breakpoint
CREATE INDEX "ledger_user" ON "moge"."credit_ledger" USING btree ("userId","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_initial_once" ON "moge"."credit_ledger" USING btree ("userId") WHERE "moge"."credit_ledger"."kind" = 'initial';--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_settlement_kind" ON "moge"."credit_ledger" USING btree ("settlementId","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "unlock_user_template" ON "moge"."template_unlocks" USING btree ("userId","templateId");--> statement-breakpoint
CREATE INDEX "unlock_popularity" ON "moge"."template_unlocks" USING btree ("templateId","created_at");
