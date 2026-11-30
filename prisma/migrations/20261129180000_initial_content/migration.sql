BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "locale" AS ENUM ('sk', 'en');

-- CreateEnum
CREATE TYPE "media_state" AS ENUM ('pending', 'ready', 'restricted', 'deleting');

-- CreateEnum
CREATE TYPE "media_role" AS ENUM ('cover', 'social', 'gallery');

-- CreateTable
CREATE TABLE "category" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "key" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category_translation" (
    "parent_id" UUID NOT NULL,
    "locale" "locale" NOT NULL,
    "label" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "category_translation_pkey" PRIMARY KEY ("parent_id","locale")
);

-- CreateTable
CREATE TABLE "tag" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "key" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tag_translation" (
    "parent_id" UUID NOT NULL,
    "locale" "locale" NOT NULL,
    "label" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tag_translation_pkey" PRIMARY KEY ("parent_id","locale")
);

-- CreateTable
CREATE TABLE "project" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "category_id" UUID,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_tag" (
    "project_id" UUID NOT NULL,
    "tag_id" UUID NOT NULL,

    CONSTRAINT "project_tag_pkey" PRIMARY KEY ("project_id","tag_id")
);

-- CreateTable
CREATE TABLE "project_translation" (
    "project_id" UUID NOT NULL,
    "locale" "locale" NOT NULL,
    "published_revision_id" UUID,
    "published_at" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_translation_pkey" PRIMARY KEY ("project_id","locale")
);

-- CreateTable
CREATE TABLE "project_revision" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "locale" "locale" NOT NULL,
    "base_published_revision_id" UUID,
    "slug" VARCHAR(100),
    "title" TEXT NOT NULL DEFAULT '',
    "summary" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "seo_title" TEXT,
    "seo_description" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sealed_at" TIMESTAMPTZ,

    CONSTRAINT "project_revision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_slug" (
    "locale" "locale" NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "project_id" UUID NOT NULL,
    "first_published_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_slug_pkey" PRIMARY KEY ("locale","slug")
);

-- CreateTable
CREATE TABLE "media_asset" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "storage_key" TEXT NOT NULL,
    "state" "media_state" NOT NULL DEFAULT 'pending',
    "mime_type" TEXT,
    "byte_size" BIGINT,
    "width" INTEGER,
    "height" INTEGER,
    "created_by_admin_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_revision_media" (
    "project_revision_id" UUID NOT NULL,
    "media_asset_id" UUID NOT NULL,
    "role" "media_role" NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "alt_text" TEXT NOT NULL,
    "caption" TEXT,

    CONSTRAINT "project_revision_media_pkey" PRIMARY KEY ("project_revision_id","role","sort_order")
);

-- CreateTable
CREATE TABLE "testimonial" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "withdrawn_at" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "testimonial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "testimonial_translation" (
    "testimonial_id" UUID NOT NULL,
    "locale" "locale" NOT NULL,
    "published_revision_id" UUID,
    "published_at" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "testimonial_translation_pkey" PRIMARY KEY ("testimonial_id","locale")
);

-- CreateTable
CREATE TABLE "testimonial_revision" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "testimonial_id" UUID NOT NULL,
    "locale" "locale" NOT NULL,
    "base_published_revision_id" UUID,
    "quote_text" TEXT NOT NULL DEFAULT '',
    "author_name" TEXT NOT NULL DEFAULT '',
    "author_context" TEXT,
    "portrait_media_id" UUID,
    "approved_at" TIMESTAMPTZ,
    "approval_reference" TEXT,
    "approval_revoked_at" TIMESTAMPTZ,
    "sealed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "testimonial_revision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_user" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "identity_issuer" TEXT NOT NULL,
    "identity_subject" TEXT NOT NULL,
    "disabled_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_session" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "admin_user_id" UUID NOT NULL,
    "token_digest" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ NOT NULL,
    "idle_expires_at" TIMESTAMPTZ NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "revoked_at" TIMESTAMPTZ,

    CONSTRAINT "admin_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_log" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_admin_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "target_entity" TEXT NOT NULL,
    "target_id" UUID NOT NULL,
    "locale" "locale",
    "occurred_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_sign_in_attempt" (
    "browser_digest" BYTEA NOT NULL,
    "state" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "verifier" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "admin_sign_in_attempt_pkey" PRIMARY KEY ("browser_digest")
);

-- CreateIndex
CREATE UNIQUE INDEX "category_key_key" ON "category"("key");

-- CreateIndex
CREATE UNIQUE INDEX "tag_key_key" ON "tag"("key");

-- CreateIndex
CREATE INDEX "project_category_id_sort_order_id_idx" ON "project"("category_id", "sort_order", "id");

-- CreateIndex
CREATE INDEX "project_tag_tag_id_project_id_idx" ON "project_tag"("tag_id", "project_id");

-- CreateIndex
CREATE INDEX "project_translation_live_idx" ON "project_translation"("locale", "project_id") WHERE ("published_revision_id" IS NOT NULL);

-- CreateIndex
CREATE INDEX "project_revision_project_id_locale_sealed_at_idx" ON "project_revision"("project_id", "locale", "sealed_at");

-- CreateIndex
CREATE INDEX "project_revision_base_published_revision_id_idx" ON "project_revision"("base_published_revision_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_revision_project_id_locale_id_key" ON "project_revision"("project_id", "locale", "id");

-- CreateIndex
CREATE UNIQUE INDEX "project_revision_one_draft" ON "project_revision"("project_id", "locale") WHERE ("sealed_at" IS NULL);

-- CreateIndex
CREATE INDEX "project_slug_project_id_locale_idx" ON "project_slug"("project_id", "locale");

-- CreateIndex
CREATE UNIQUE INDEX "media_asset_storage_key_key" ON "media_asset"("storage_key");

-- CreateIndex
CREATE INDEX "media_asset_state_updated_at_idx" ON "media_asset"("state", "updated_at");

-- CreateIndex
CREATE INDEX "media_asset_created_by_admin_id_idx" ON "media_asset"("created_by_admin_id");

-- CreateIndex
CREATE INDEX "project_revision_media_media_asset_id_idx" ON "project_revision_media"("media_asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_revision_media_project_revision_id_role_media_asset_key" ON "project_revision_media"("project_revision_id", "role", "media_asset_id");

-- CreateIndex
CREATE INDEX "testimonial_sort_order_id_idx" ON "testimonial"("sort_order", "id");

-- CreateIndex
CREATE INDEX "testimonial_translation_live_idx" ON "testimonial_translation"("locale", "testimonial_id") WHERE ("published_revision_id" IS NOT NULL);

-- CreateIndex
CREATE INDEX "testimonial_revision_testimonial_id_locale_sealed_at_idx" ON "testimonial_revision"("testimonial_id", "locale", "sealed_at");

-- CreateIndex
CREATE INDEX "testimonial_revision_base_published_revision_id_idx" ON "testimonial_revision"("base_published_revision_id");

-- CreateIndex
CREATE INDEX "testimonial_revision_portrait_media_id_idx" ON "testimonial_revision"("portrait_media_id");

-- CreateIndex
CREATE UNIQUE INDEX "testimonial_revision_testimonial_id_locale_id_key" ON "testimonial_revision"("testimonial_id", "locale", "id");

-- CreateIndex
CREATE UNIQUE INDEX "testimonial_revision_one_draft" ON "testimonial_revision"("testimonial_id", "locale") WHERE ("sealed_at" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "admin_user_identity_issuer_identity_subject_key" ON "admin_user"("identity_issuer", "identity_subject");

-- CreateIndex
CREATE UNIQUE INDEX "admin_session_token_digest_key" ON "admin_session"("token_digest");

-- CreateIndex
CREATE INDEX "admin_session_admin_user_id_revoked_at_idx" ON "admin_session"("admin_user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "admin_session_idle_expires_at_idx" ON "admin_session"("idle_expires_at");

-- CreateIndex
CREATE INDEX "admin_session_expires_at_idx" ON "admin_session"("expires_at");

-- CreateIndex
CREATE INDEX "admin_audit_log_actor_admin_id_occurred_at_idx" ON "admin_audit_log"("actor_admin_id", "occurred_at");

-- CreateIndex
CREATE INDEX "admin_audit_log_target_entity_target_id_occurred_at_idx" ON "admin_audit_log"("target_entity", "target_id", "occurred_at");

-- CreateIndex
CREATE INDEX "admin_audit_log_occurred_at_idx" ON "admin_audit_log"("occurred_at");

-- CreateIndex
CREATE INDEX "admin_sign_in_attempt_expires_at_idx" ON "admin_sign_in_attempt"("expires_at");

-- AddForeignKey
ALTER TABLE "category_translation" ADD CONSTRAINT "category_translation_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "category"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "tag_translation" ADD CONSTRAINT "tag_translation_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "tag"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "project" ADD CONSTRAINT "project_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "category"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "project_tag" ADD CONSTRAINT "project_tag_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "project_tag" ADD CONSTRAINT "project_tag_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tag"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "project_translation" ADD CONSTRAINT "project_translation_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "project_translation" ADD CONSTRAINT "project_translation_project_id_locale_published_revision_i_fkey" FOREIGN KEY ("project_id", "locale", "published_revision_id") REFERENCES "project_revision"("project_id", "locale", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "project_revision" ADD CONSTRAINT "project_revision_project_id_locale_fkey" FOREIGN KEY ("project_id", "locale") REFERENCES "project_translation"("project_id", "locale") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "project_revision" ADD CONSTRAINT "project_revision_project_id_locale_base_published_revision_fkey" FOREIGN KEY ("project_id", "locale", "base_published_revision_id") REFERENCES "project_revision"("project_id", "locale", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "project_slug" ADD CONSTRAINT "project_slug_project_id_locale_fkey" FOREIGN KEY ("project_id", "locale") REFERENCES "project_translation"("project_id", "locale") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "media_asset" ADD CONSTRAINT "media_asset_created_by_admin_id_fkey" FOREIGN KEY ("created_by_admin_id") REFERENCES "admin_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "project_revision_media" ADD CONSTRAINT "project_revision_media_project_revision_id_fkey" FOREIGN KEY ("project_revision_id") REFERENCES "project_revision"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "project_revision_media" ADD CONSTRAINT "project_revision_media_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_asset"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "testimonial_translation" ADD CONSTRAINT "testimonial_translation_testimonial_id_fkey" FOREIGN KEY ("testimonial_id") REFERENCES "testimonial"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "testimonial_translation" ADD CONSTRAINT "testimonial_translation_testimonial_id_locale_published_re_fkey" FOREIGN KEY ("testimonial_id", "locale", "published_revision_id") REFERENCES "testimonial_revision"("testimonial_id", "locale", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "testimonial_revision" ADD CONSTRAINT "testimonial_revision_testimonial_id_locale_fkey" FOREIGN KEY ("testimonial_id", "locale") REFERENCES "testimonial_translation"("testimonial_id", "locale") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "testimonial_revision" ADD CONSTRAINT "testimonial_revision_testimonial_id_locale_base_published__fkey" FOREIGN KEY ("testimonial_id", "locale", "base_published_revision_id") REFERENCES "testimonial_revision"("testimonial_id", "locale", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "testimonial_revision" ADD CONSTRAINT "testimonial_revision_portrait_media_id_fkey" FOREIGN KEY ("portrait_media_id") REFERENCES "media_asset"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "admin_session" ADD CONSTRAINT "admin_session_admin_user_id_fkey" FOREIGN KEY ("admin_user_id") REFERENCES "admin_user"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "admin_audit_log" ADD CONSTRAINT "admin_audit_log_actor_admin_id_fkey" FOREIGN KEY ("actor_admin_id") REFERENCES "admin_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

COMMIT;
