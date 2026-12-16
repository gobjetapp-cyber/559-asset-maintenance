import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";
import { audit } from "./audit";
import type { CurrentUser } from "./auth";
import type { ToolParse } from "./tool-import";

const review = (flags: string[]) => (flags.length ? flags.join("\n").slice(0, 2000) : null);

/** So với danh sách đang có: dòng nào thêm mới, dòng nào cập nhật (theo khóa nhập) */
export async function previewTools(p: ToolParse) {
  const existing = await prisma.tool.findMany({ where: { importKey: { in: p.rows.map((r) => r.key) } }, select: { importKey: true } });
  const have = new Set(existing.map((t) => t.importKey));
  return p.rows.map((r) => ({ ...r, action: have.has(r.key) ? ("update" as const) : ("create" as const) }));
}

/** Tìm mã CC-xxxx tiếp theo */
async function nextNumber(tx: Prisma.TransactionClient) {
  const rows = await tx.$queryRaw<{ n: number | null }[]>`SELECT MAX(CAST(SUBSTRING(code FROM 4) AS INTEGER)) n FROM tools WHERE code ~ '^CC-[0-9]+$'`;
  return (rows[0]?.n ?? 0) + 1;
}

export const toolCode = (n: number) => `CC-${String(n).padStart(4, "0")}`;

export async function createToolCode(tx: Prisma.TransactionClient) {
  return toolCode(await nextNumber(tx));
}

/**
 * Nhập danh sách CCDC. Dòng mới: thêm. Dòng đã nhập trước (cùng khóa): cập nhật số liệu theo sổ,
 * giữ tình trạng và nơi dùng đang có.
 */
export async function applyTools(p: ToolParse, user: CurrentUser, fileName: string) {
  return prisma.$transaction(
    async (tx) => {
      const existing = new Map((await tx.tool.findMany({ where: { importKey: { in: p.rows.map((r) => r.key) } } })).map((t) => [t.importKey!, t]));
      let n = await nextNumber(tx);
      let created = 0;
      let updated = 0;
      for (const r of p.rows) {
        const book = {
          name: r.name.slice(0, 400),
          section: r.section?.slice(0, 150) ?? null,
          groupCode: r.groupCode?.slice(0, 20) ?? null,
          unit: r.unit?.slice(0, 30) ?? null,
          quantity: r.quantity,
          value: r.value,
          inServiceDate: r.date ? new Date(`${r.date}T00:00:00Z`) : null,
          inServiceText: r.dateText?.slice(0, 50) ?? null,
          condition: r.condition,
          note: r.note,
        };
        const cur = existing.get(r.key);
        if (!cur) {
          await tx.tool.create({
            data: { ...book, code: toolCode(n++), location: r.location?.slice(0, 300) ?? null, usedBy: r.usedBy?.slice(0, 150) ?? null, status: r.status, damagedQty: r.damagedQty, needsReview: review(r.flags), importKey: r.key },
          });
          created++;
        } else {
          // Chỉ cập nhật số liệu theo sổ; tình trạng, nơi dùng, số hư hỏng có thể đã được sửa tay nên giữ nguyên
          await tx.tool.update({ where: { id: cur.id }, data: book });
          updated++;
        }
      }
      await audit(user, "TOOL_IMPORT", "Tool", null, `Nhập ${p.rows.length} công cụ dụng cụ từ file ${fileName}`, null, { created, updated, sheets: p.sheets }, tx);
      return { created, updated };
    },
    { timeout: 120_000 },
  );
}
