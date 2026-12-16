import "server-only";
import { prisma } from "./db";
import { listInstallations } from "./part-install";
import { suggestPurchase } from "./part-life";

/**
 * Danh sách vật tư nên mua: hàng dưới mức tối thiểu, hoặc tồn không đủ để thay
 * cho những linh kiện trên máy đã đến / sắp đến hạn thay.
 */
export async function purchaseList() {
  const [parts, open] = await Promise.all([
    prisma.sparePart.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, include: { supplier: { select: { name: true } } } }),
    listInstallations({ removedAt: null, sparePart: { isActive: true } }),
  ]);
  const due = new Map<number, { qty: number; assets: Set<string> }>();
  for (const i of open) {
    if (i.state !== "SOON" && i.state !== "OVER") continue;
    const d = due.get(i.sparePart.id) ?? { qty: 0, assets: new Set<string>() };
    d.qty += i.quantity;
    d.assets.add(i.asset.code);
    due.set(i.sparePart.id, d);
  }
  const items = parts
    .map((p) => {
      const onHand = Number(p.quantityOnHand), minQuantity = Number(p.minQuantity), unitPrice = Number(p.unitPrice);
      const d = due.get(p.id);
      const dueQty = d?.qty ?? 0;
      const buy = suggestPurchase({ onHand, minQuantity, dueQty });
      const reasons: string[] = [];
      if (onHand <= minQuantity && minQuantity > 0) reasons.push("Dưới mức tối thiểu");
      if (dueQty > 0) reasons.push(`${dueQty} cái trên máy ${[...d!.assets].join(", ")} sắp đến hạn thay`);
      return {
        id: p.id, code: p.code, name: p.name, unit: p.unit, groupName: p.groupName, supplier: p.supplier?.name ?? null,
        onHand, minQuantity, dueQty, buy, unitPrice, amount: Math.round(buy * unitPrice), reason: reasons.join("; ") || "Hết hàng",
      };
    })
    .filter((x) => x.buy > 0);
  return { items, total: items.reduce((s, x) => s + x.amount, 0) };
}
