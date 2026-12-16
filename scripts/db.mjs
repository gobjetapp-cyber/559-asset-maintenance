// Quản lý cơ sở dữ liệu PostgreSQL chạy kèm dự án (dùng khi chạy trên máy, không Docker).
// Cách dùng:  node scripts/db.mjs init | start | stop | status
// Dữ liệu nằm trong thư mục .pgdata (không đưa lên GitHub).
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import os from "node:os";
import "dotenv/config";

const root = path.resolve(import.meta.dirname, "..");
const dataDir = path.join(root, ".pgdata");
const logFile = path.join(root, ".pgdata.log");

function binDir() {
  const require = createRequire(import.meta.url);
  const plat = process.platform === "win32" ? "windows" : process.platform;
  const main = require.resolve(`@embedded-postgres/${plat}-${process.arch}`);
  return path.join(path.dirname(main), "..", "native", "bin");
}
const exe = (n) => path.join(binDir(), process.platform === "win32" ? `${n}.exe` : n);

function parseUrl() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("Thiếu DATABASE_URL trong file .env");
  const u = new URL(raw);
  return {
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    port: u.port || "5432",
    db: u.pathname.replace(/^\//, ""),
  };
}

function status() {
  if (!existsSync(dataDir)) return false;
  const r = spawnSync(exe("pg_ctl"), ["status", "-D", dataDir], { encoding: "utf8" });
  return r.status === 0;
}

async function init() {
  const c = parseUrl();
  if (existsSync(path.join(dataDir, "PG_VERSION"))) {
    console.log("Cơ sở dữ liệu đã được tạo từ trước – bỏ qua bước tạo.");
  } else {
    mkdirSync(dataDir, { recursive: true });
    const pwFile = path.join(os.tmpdir(), `pw559-${process.pid}.txt`);
    writeFileSync(pwFile, c.password);
    try {
      execFileSync(
        exe("initdb"),
        ["-D", dataDir, "-U", c.user, `--pwfile=${pwFile}`, "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C"],
        { stdio: "inherit" },
      );
    } finally {
      rmSync(pwFile, { force: true });
    }
  }
  await start();
  // Tạo database nếu chưa có
  const pg = (await import("pg")).default;
  const client = new pg.Client({ host: "127.0.0.1", port: Number(c.port), user: c.user, password: c.password, database: "postgres" });
  await client.connect();
  const r = await client.query("select 1 from pg_database where datname = $1", [c.db]);
  if (r.rowCount === 0) {
    await client.query(`create database "${c.db.replace(/"/g, "")}"`);
    console.log(`Đã tạo database ${c.db}`);
  }
  await client.end();
}

async function start() {
  if (status()) {
    console.log("PostgreSQL đang chạy.");
    return;
  }
  const c = parseUrl();
  execFileSync(
    exe("pg_ctl"),
    // Luôn bật ghi chắc xuống ổ đĩa: mất điện đột ngột vẫn giữ được dữ liệu đã lưu
    ["start", "-w", "-t", "120", "-D", dataDir, "-l", logFile, "-o", `-p ${c.port} -h 127.0.0.1 -c fsync=on -c synchronous_commit=on -c full_page_writes=on`],
    // stdio "ignore": để tiến trình PostgreSQL chạy nền không giữ cửa sổ lệnh
    { stdio: "ignore", windowsHide: true },
  );
  console.log(`PostgreSQL đã chạy ở cổng ${c.port}.`);
}

function stop() {
  if (!status()) {
    console.log("PostgreSQL không chạy.");
    return;
  }
  execFileSync(exe("pg_ctl"), ["stop", "-w", "-D", dataDir, "-m", "fast"], { stdio: "inherit" });
}

const cmd = process.argv[2];
try {
  if (cmd === "init") await init();
  else if (cmd === "start") await start();
  else if (cmd === "stop") stop();
  else if (cmd === "status") console.log(status() ? "Đang chạy" : "Đã dừng");
  else console.log("Dùng: node scripts/db.mjs init | start | stop | status");
} catch (e) {
  console.error("Lỗi:", e.message);
  process.exit(1);
}
