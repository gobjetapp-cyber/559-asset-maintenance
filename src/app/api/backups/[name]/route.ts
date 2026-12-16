import { readFile } from "node:fs/promises";
import { api } from "@/lib/api";
import { backupPath } from "@/lib/backup";
import { fileResponse } from "@/lib/excel";
import { notFound } from "@/lib/errors";

// Tải 1 bản sao lưu về máy
export const GET = api(["backup.manage"], async ({ params }) => {
  const file = await backupPath(params.name);
  const buf = await readFile(file).catch(() => null);
  if (!buf) throw notFound("Bản sao lưu");
  return fileResponse(buf, params.name, "application/gzip");
});
