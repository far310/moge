CREATE TABLE "moge"."template_dictionary" (
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "template_dictionary_kind_key_pk" PRIMARY KEY("kind","key")
);
