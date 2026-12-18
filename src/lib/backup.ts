import "server-only";
// Sao lưu và phục hồi toàn bộ dữ liệu.
// - Cơ sở dữ liệu: ghi ra 1 file .json.gz (mỗi dòng 1 bản ghi), không cần công cụ pg_dump.
// - File đính kèm (ảnh, tài liệu): chép sang thư mục sao lưu, chỉ chép file mới.
// Thư mục sao lưu nên đặt trong thư mục Google Drive trên máy để tự đưa lên Drive.
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { createGunzip, createGzip } from "node:zlib";
import pg from "pg";
import { prisma } from "./db";
import { badRequest } from "./errors";
import { getSettings } from "./settings";
import { UPLOAD_DIR } from "./storage";

export const BACKUP_FORMAT = "559-backup";
const DB_SUB = "csdl";
const FILES_SUB = "tep-dinh-kem";
const MIN_KEEP = 3; // luôn giữ ít nhất 3 bản mới nhất dù đã quá hạn
// Các cài đặt riêng của từng máy: giữ nguyên khi phục hồi dữ liệu từ máy khác
const LOCAL_KEYS = ["backup_dir", "backup_keep_days", "backup_hour", "mail_last_digest_at", "backup_last_at", "backup_last_file", "backup_last_error", "backup_last_size"];
const NAME_RE = /^559-\d{8}-\d{6}(-\d+)?\.json\.gz$/;
const SKIP_TABLES = new Set(["_prisma_migrations"]);

export type BackupFile = { name: string; size: number; createdAt: string };
export type BackupStatus = { dir: string; lastAt: string | null; lastFile: string | null; lastError: string | null; lastSize: number | null; running: boolean };

let running: Promise<unknown> | null = null;

export async function backupDir() {
  const s = await getSettings();
  return path.resolve(s.backup_dir?.trim() || process.env.BACKUP_DIR || path.join(process.cwd(), "backups"));
}

function client() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Thiếu DATABASE_URL");
  return new pg.Client({ connectionString: url });
}

async function setStatus(values: Record<string, string>) {
  for (const [key, value] of Object.entries(values)) {
    await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
}

export async function backupStatus(): Promise<BackupStatus> {
  const rows = await prisma.setting.findMany({ where: { key: { startsWith: "backup_last_" } } });
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    dir: await backupDir(),
    lastAt: m.backup_last_at || null,
    lastFile: m.backup_last_file || null,
    lastError: m.backup_last_error || null,
    lastSize: m.backup_last_size ? Number(m.backup_last_size) : null,
    running: !!running,
  };
}

function stampName(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `559-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.json.gz`;
}

async function tables(c: pg.Client) {
  const r = await c.query<{ t: string }>("select tablename t from pg_tables where schemaname = 'public' order by tablename");
  return r.rows.map((x) => x.t).filter((t) => !SKIP_TABLES.has(t));
}

async function migrations(c: pg.Client) {
  const r = await c.query<{ n: string }>("select migration_name n from _prisma_migrations where finished_at is not null and rolled_back_at is null order by migration_name");
  return r.rows.map((x) => x.n);
}

/** Ghi CSDL ra file .json.gz trong 1 lần chụp nhất quán */
async function dumpDatabase(file: string) {
  const c = client();
  await c.connect();
  const tmp = `${file}.tmp`;
  const gz = createGzip({ level: 6 });
  const out = createWriteStream(tmp);
  const done = new Promise<void>((res, rej) => { out.on("finish", res); out.on("error", rej); gz.on("error", rej); });
  gz.pipe(out);
  const write = (s: string) => (gz.write(s + "\n") ? Promise.resolve() : new Promise<void>((r) => gz.once("drain", r)));
  const counts: Record<string, number> = {};
  try {
    await c.query("begin isolation level repeatable read read only");
    const list = await tables(c);
    const header = { format: BACKUP_FORMAT, version: 1, createdAt: new Date().toISOString(), migrations: await migrations(c), tables: list };
    await write(JSON.stringify(header));
    for (const t of list) {
      counts[t] = 0;
      await c.query(`declare cur no scroll cursor for select row_to_json(x)::text j from "${t}" x`);
      for (;;) {
        const r = await c.query<{ j: string }>("fetch 2000 from cur");
        if (!r.rows.length) break;
        for (const row of r.rows) await write(`{"t":${JSON.stringify(t)},"r":${row.j}}`);
        counts[t] += r.rows.length;
      }
      await c.query("close cur");
    }
    await write(JSON.stringify({ end: true, counts }));
    await c.query("commit");
  } catch (e) {
    gz.destroy();
    out.destroy();
    await rm(tmp, { force: true });
    throw e;
  } finally {
    await c.end().catch(() => {});
  }
  gz.end();
  await done;
  await rename(tmp, file);
  return counts;
}

/** Chép file đính kèm mới (chưa có hoặc khác dung lượng) sang thư mục đích */
async function mirrorFiles(from: string, to: string) {
  let copied = 0;
  const walk = async (rel: string) => {
    let entries;
    try {
      entries = await readdir(path.join(from, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const r = path.join(rel, e.name);
      if (e.isDirectory()) await walk(r);
      else if (e.isFile()) {
        const src = path.join(from, r);
        const dst = path.join(to, r);
        const [a, b] = await Promise.all([stat(src), stat(dst).catch(() => null)]);
        if (b && b.size === a.size) continue;
        await mkdir(path.dirname(dst), { recursive: true });
        await copyFile(src, `${dst}.tmp`);
        await rename(`${dst}.tmp`, dst);
        copied++;
      }
    }
  };
  await walk("");
  return copied;
}

export async function listBackups(): Promise<BackupFile[]> {
  const dir = path.join(await backupDir(), DB_SUB);
  let names: string[] = [];
  try {
    names = (await readdir(dir)).filter((n) => NAME_RE.test(n));
  } catch {
    return [];
  }
  const out = await Promise.all(names.map(async (name) => {
    const s = await stat(path.join(dir, name));
    return { name, size: s.size, createdAt: s.mtime.toISOString() };
  }));
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name));
}

async function prune(keepDays: number) {
  const dir = path.join(await backupDir(), DB_SUB);
  const list = await listBackups();
  const limit = Date.now() - keepDays * 86400_000;
  let removed = 0;
  for (const [i, f] of list.entries()) {
    if (i < MIN_KEEP) continue;
    if (new Date(f.createdAt).getTime() < limit) {
      await rm(path.join(dir, f.name), { force: true });
      removed++;
    }
  }
  return removed;
}

export type BackupResult = { file: string; size: number; rows: number; filesCopied: number; removed: number };

/** Chạy 1 lần sao lưu. Nếu đang có lần khác chạy thì chờ lần đó xong rồi chạy tiếp. */
export async function runBackup(): Promise<BackupResult> {
  while (running) await running.catch(() => {});
  const job = (async () => {
    const s = await getSettings();
    const dir = await backupDir();
    try {
      await mkdir(path.join(dir, DB_SUB), { recursive: true });
      // Không bao giờ ghi đè bản cũ: trùng giây thì thêm số đuôi
      let name = stampName();
      for (let i = 1; await stat(path.join(dir, DB_SUB, name)).catch(() => null); i++) name = stampName().replace(".json.gz", `-${i}.json.gz`);
      const file = path.join(dir, DB_SUB, name);
      const counts = await dumpDatabase(file);
      const size = (await stat(file)).size;
      const filesCopied = await mirrorFiles(UPLOAD_DIR, path.join(dir, FILES_SUB));
      const removed = await prune(Math.max(1, Number(s.backup_keep_days) || 30));
      await setStatus({ backup_last_at: new Date().toISOString(), backup_last_file: name, backup_last_error: "", backup_last_size: String(size) });
      return { file: name, size, rows: Object.values(counts).reduce((a, b) => a + b, 0), filesCopied, removed };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await setStatus({ backup_last_error: `${new Date().toISOString()} ${msg}`.slice(0, 500) }).catch(() => {});
      throw e;
    }
  })();
  running = job;
  try {
    return await job;
  } finally {
    running = null;
  }
}

type Header = { format: string; version: number; createdAt: string; migrations: string[]; tables: string[] };

async function* readBackup(file: string) {
  const rl = readline.createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) if (line) yield line;
}

/** Đọc phần đầu file để kiểm tra trước khi phục hồi */
export async function inspectBackup(file: string) {
  for await (const line of readBackup(file)) {
    const h = JSON.parse(line) as Header;
    if (h.format !== BACKUP_FORMAT) throw badRequest("File này không phải bản sao lưu của phần mềm 559");
    return h;
  }
  throw badRequest("File sao lưu rỗng");
}

export async function backupPath(name: string) {
  if (!NAME_RE.test(name)) throw badRequest("Tên bản sao lưu không hợp lệ");
  return path.join(await backupDir(), DB_SUB, name);
}

/**
 * Phục hồi toàn bộ dữ liệu từ 1 bản sao lưu. Trước khi phục hồi tự sao lưu dữ liệu hiện tại.
 * Cài đặt riêng của máy (thư mục sao lưu, giờ sao lưu) được giữ nguyên.
 */
export async function restoreBackup(file: string, filesFrom?: string) {
  const header = await inspectBackup(file);
  const c0 = client();
  await c0.connect();
  let current: string[];
  try {
    current = await migrations(c0);
    const su = await c0.query<{ s: boolean }>("select rolsuper s from pg_roles where rolname = current_user");
    if (!su.rows[0]?.s) throw badRequest("Tài khoản cơ sở dữ liệu không đủ quyền để phục hồi");
  } finally {
    await c0.end().catch(() => {});
  }
  if (header.migrations.join("|") !== current.join("|")) {
    const newer = header.migrations.filter((m) => !current.includes(m)).length;
    throw badRequest(
      newer
        ? "Bản sao lưu được tạo từ phiên bản phần mềm mới hơn. Hãy cập nhật phần mềm trên máy này trước khi phục hồi."
        : "Bản sao lưu được tạo từ phiên bản phần mềm cũ hơn. Hãy cập nhật phần mềm trên máy kia, sao lưu lại rồi phục hồi.",
    );
  }

  const before = await runBackup();
  const keep = await prisma.setting.findMany({ where: { key: { in: LOCAL_KEYS } } });

  const c = client();
  await c.connect();
  const counts: Record<string, number> = {};
  try {
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    const list = (await tables(c)).filter((t) => header.tables.includes(t));
    await c.query(`truncate ${list.map((t) => `"${t}"`).join(", ")} restart identity cascade`);
    let batch: string[] = [];
    let table = "";
    const flush = async () => {
      if (!batch.length) return;
      await c.query(`insert into "${table}" select * from json_populate_recordset(null::"${table}", $1::json)`, [`[${batch.join(",")}]`]);
      counts[table] = (counts[table] ?? 0) + batch.length;
      batch = [];
    };
    let first = true;
    let ended = false;
    for await (const line of readBackup(file)) {
      if (first) { first = false; continue; }
      const m = /^\{"t":("(?:[^"\\]|\\.)*"),"r":/.exec(line);
      if (!m) {
        if (JSON.parse(line).end) ended = true;
        continue;
      }
      const t = JSON.parse(m[1]) as string;
      if (!list.includes(t)) continue;
      if (t !== table) { await flush(); table = t; }
      batch.push(line.slice(m[0].length, -1));
      if (batch.length >= 500) await flush();
    }
    await flush();
    if (!ended) throw badRequest("File sao lưu bị thiếu phần cuối (có thể chưa tải xong từ Drive)");
    // Đặt lại bộ đếm số thứ tự tự tăng
    const seq = await c.query<{ t: string; col: string; s: string }>(
      `select c.table_name t, c.column_name col, pg_get_serial_sequence(format('%I', c.table_name), c.column_name) s
       from information_schema.columns c where c.table_schema = 'public' and pg_get_serial_sequence(format('%I', c.table_name), c.column_name) is not null`,
    );
    for (const r of seq.rows) {
      await c.query(`select setval($1, coalesce((select max("${r.col}") from "${r.t}"), 0) + 1, false)`, [r.s]);
    }
    for (const k of keep) {
      await c.query("insert into settings (key, value, updated_at) values ($1, $2, now()) on conflict (key) do update set value = excluded.value", [k.key, k.value]);
    }
    await c.query("commit");
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    await c.end().catch(() => {});
  }
  const filesCopied = await mirrorFiles(filesFrom ?? path.join(path.dirname(path.dirname(file)), FILES_SUB), UPLOAD_DIR);
  return { backupBefore: before.file, rows: Object.values(counts).reduce((a, b) => a + b, 0), counts, filesCopied, createdAt: header.createdAt };
}
