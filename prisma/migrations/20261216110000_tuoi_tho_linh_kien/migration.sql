-- Theo dõi linh kiện lắp vào máy: ngày lắp, thời gian dùng, tuổi thọ dự kiến

-- AlterTable
ALTER TABLE "spare_parts" ADD COLUMN     "expected_life_days" INTEGER,
ADD COLUMN     "expected_life_hours" INTEGER,
ADD COLUMN     "track_life" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "part_installations" (
    "id" SERIAL NOT NULL,
    "spare_part_id" INTEGER NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "quantity" DECIMAL(14,2) NOT NULL,
    "installed_at" TIMESTAMP(3) NOT NULL,
    "install_hours" DECIMAL(12,1),
    "inventory_transaction_id" INTEGER,
    "repair_request_id" INTEGER,
    "maintenance_task_id" INTEGER,
    "removed_at" TIMESTAMP(3),
    "remove_hours" DECIMAL(12,1),
    "remove_reason" VARCHAR(500),
    "removed_by_txn_id" INTEGER,
    "note" VARCHAR(500),
    "created_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "part_installations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "part_installations_asset_id_spare_part_id_removed_at_idx" ON "part_installations"("asset_id", "spare_part_id", "removed_at");

-- CreateIndex
CREATE INDEX "part_installations_spare_part_id_removed_at_idx" ON "part_installations"("spare_part_id", "removed_at");

-- CreateIndex
CREATE INDEX "part_installations_inventory_transaction_id_idx" ON "part_installations"("inventory_transaction_id");

-- CreateIndex
CREATE INDEX "part_installations_removed_by_txn_id_idx" ON "part_installations"("removed_by_txn_id");

-- AddForeignKey
ALTER TABLE "part_installations" ADD CONSTRAINT "part_installations_spare_part_id_fkey" FOREIGN KEY ("spare_part_id") REFERENCES "spare_parts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_installations" ADD CONSTRAINT "part_installations_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
