-- Danh sách công cụ dụng cụ (CCDC), tách riêng khỏi tài sản cố định
-- CreateEnum
CREATE TYPE "ToolStatus" AS ENUM ('IN_USE', 'UNUSED', 'DAMAGED', 'DISPOSED');

-- CreateTable
CREATE TABLE "tools" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(400) NOT NULL,
    "section" VARCHAR(150),
    "group_code" VARCHAR(20),
    "unit" VARCHAR(30),
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "damaged_qty" INTEGER NOT NULL DEFAULT 0,
    "value" DECIMAL(18,0),
    "in_service_date" DATE,
    "in_service_text" VARCHAR(50),
    "location" VARCHAR(300),
    "used_by" VARCHAR(150),
    "status" "ToolStatus" NOT NULL DEFAULT 'IN_USE',
    "condition" TEXT,
    "note" TEXT,
    "needs_review" TEXT,
    "import_key" VARCHAR(80),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tools_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tools_code_key" ON "tools"("code");

-- CreateIndex
CREATE UNIQUE INDEX "tools_import_key_key" ON "tools"("import_key");

-- CreateIndex
CREATE INDEX "tools_status_idx" ON "tools"("status");

-- CreateIndex
CREATE INDEX "tools_section_idx" ON "tools"("section");
