import { api, idParam } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";

// Xóa dòng ghi nhận "đang lắp sẵn" nhập nhầm. Lần lắp đi kèm phiếu xuất thì phải trả lại kho ở phiếu đó.
export const DELETE = api(["part.manage"], async ({ params, user }) => {
  const id = idParam(params);
  const o = await prisma.partInstallation.findUnique({ where: { id } });
  if (!o) throw notFound("Lần lắp linh kiện");
  if (o.inventoryTransactionId != null) throw conflict("Lần lắp này đi kèm phiếu xuất kho, không xóa được. Nếu xuất nhầm thì trả lại kho ở phiếu sửa chữa / bảo trì.");
  await prisma.$transaction(async (tx) => {
    await tx.partInstallation.delete({ where: { id } });
    await audit(user, "PART_INSTALL_DELETE", "SparePart", o.sparePartId, `Xóa ghi nhận lắp linh kiện (lần lắp ${id})`, o, null, tx);
  });
  return { ok: true };
});
