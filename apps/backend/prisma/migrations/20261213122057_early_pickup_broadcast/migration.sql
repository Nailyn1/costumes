-- CreateEnum
CREATE TYPE "BroadcastStatus" AS ENUM ('running', 'paused', 'stopped', 'finished');

-- CreateEnum
CREATE TYPE "BroadcastPauseReason" AS ENUM ('whatsapp_offline', 'send_errors', 'manual', 'uncertain_delivery');

-- CreateEnum
CREATE TYPE "BroadcastAttemptStatus" AS ENUM ('pending', 'sending', 'resolved', 'uncertain');

-- CreateEnum
CREATE TYPE "NotificationSkipReason" AS ENUM ('visit_not_reserved', 'stopped');

-- AlterEnum
ALTER TYPE "NotificationStatus" ADD VALUE 'skipped';

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "broadcast_id" INTEGER,
ADD COLUMN     "message_text" TEXT,
ADD COLUMN     "skip_reason" "NotificationSkipReason";

-- CreateTable
CREATE TABLE "broadcasts" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "status" "BroadcastStatus" NOT NULL DEFAULT 'running',
    "paused_reason" "BroadcastPauseReason",
    "created_by_user_id" INTEGER NOT NULL,
    "templates" JSONB NOT NULL,
    "closing_time" TEXT NOT NULL,
    "step_sequence" INTEGER NOT NULL DEFAULT 0,
    "consecutive_errors" INTEGER NOT NULL DEFAULT 0,
    "next_step_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "broadcasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "broadcast_recipients" (
    "id" SERIAL NOT NULL,
    "broadcast_id" INTEGER NOT NULL,
    "client_id" INTEGER NOT NULL,
    "visit_ids" INTEGER[],
    "sort_order" INTEGER NOT NULL,
    "variant_index" INTEGER NOT NULL,
    "notification_id" INTEGER NOT NULL,
    "attempt_status" "BroadcastAttemptStatus" NOT NULL DEFAULT 'pending',
    "attempt_started_at" TIMESTAMP(3),
    "attempt_finished_at" TIMESTAMP(3),
    "error_text" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "broadcast_recipients_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "broadcasts_status_next_step_at_idx" ON "broadcasts"("status", "next_step_at");

-- CreateIndex
CREATE INDEX "broadcasts_created_by_user_id_idx" ON "broadcasts"("created_by_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "broadcasts_active_date_key" ON "broadcasts"("date") WHERE (deleted_at IS NULL AND status IN ('running', 'paused'));

-- CreateIndex
CREATE UNIQUE INDEX "broadcast_recipients_notification_id_key" ON "broadcast_recipients"("notification_id");

-- CreateIndex
CREATE INDEX "broadcast_recipients_client_id_idx" ON "broadcast_recipients"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "broadcast_recipients_broadcast_id_client_id_key" ON "broadcast_recipients"("broadcast_id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "broadcast_recipients_broadcast_id_sort_order_key" ON "broadcast_recipients"("broadcast_id", "sort_order");

-- CreateIndex
CREATE INDEX "notifications_broadcast_id_status_idx" ON "notifications"("broadcast_id", "status");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_broadcast_id_fkey" FOREIGN KEY ("broadcast_id") REFERENCES "broadcasts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "broadcasts" ADD CONSTRAINT "broadcasts_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "broadcast_recipients" ADD CONSTRAINT "broadcast_recipients_broadcast_id_fkey" FOREIGN KEY ("broadcast_id") REFERENCES "broadcasts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "broadcast_recipients" ADD CONSTRAINT "broadcast_recipients_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "broadcast_recipients" ADD CONSTRAINT "broadcast_recipients_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
