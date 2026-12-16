import type { Tx } from "./db";

/** Mã theo tháng: SC-2612-0001 (SC = tiền tố, 26 = năm, 12 = tháng). Tăng nguyên tử → không trùng. */
export async function nextMonthlyCode(tx: Tx, prefix: string, date = new Date()) {
  const yy = String(date.getFullYear()).slice(2);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const key = `${prefix}-${yy}${mm}`;
  const n = await bump(tx, key);
  return `${key}-${String(n).padStart(4, "0")}`;
}

/** Mã liên tục: KH-0001 */
export async function nextSimpleCode(tx: Tx, prefix: string, width = 4) {
  const n = await bump(tx, prefix);
  return `${prefix}-${String(n).padStart(width, "0")}`;
}

async function bump(tx: Tx, key: string) {
  const rows = await tx.$queryRaw<{ last_value: number }[]>`
    INSERT INTO code_sequences (key, last_value) VALUES (${key}, 1)
    ON CONFLICT (key) DO UPDATE SET last_value = code_sequences.last_value + 1
    RETURNING last_value`;
  return rows[0].last_value;
}
