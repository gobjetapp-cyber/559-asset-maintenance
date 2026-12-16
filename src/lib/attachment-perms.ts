import type { PermissionCode } from "./permissions";

export function attachmentPerms(entityType: string): PermissionCode[] {
  if (entityType.startsWith("ASSET")) return ["asset.edit", "asset.create"];
  if (entityType === "REPAIR_INCIDENT") return ["repair.create", "repair.update"];
  if (entityType.startsWith("REPAIR")) return ["repair.update", "repair.approve"];
  return ["task.execute"];
}
export function attachmentViewPerms(entityType: string): PermissionCode[] {
  if (entityType.startsWith("ASSET")) return ["asset.view"];
  if (entityType.startsWith("REPAIR")) return ["repair.view"];
  return ["task.view"];
}
