// Sao lưu / phục hồi chạy từ cửa sổ lệnh (dùng trong bộ cài và khi cập nhật phần mềm).
// Chạy: npx tsx --conditions=react-server scripts/sao-luu.ts                 → sao lưu ngay
//       npx tsx --conditions=react-server scripts/sao-luu.ts phuc-hoi <file> → phục hồi từ file .json.gz
import "dotenv/config";
import path from "node:path";

async function main() {
  const { runBackup, restoreBackup } = await import("../src/lib/backup");
  const [cmd, file] = process.argv.slice(2);
  if (cmd === "phuc-hoi") {
    if (!file) throw new Error("Thiếu đường dẫn file sao lưu");
    const r = await restoreBackup(path.resolve(file));
    console.log(`Đã phục hồi ${r.rows} dòng dữ liệu (bản sao lưu lúc ${r.createdAt}), chép ${r.filesCopied} file đính kèm. Dữ liệu cũ đã lưu ở ${r.backupBefore}.`);
  } else {
    const r = await runBackup();
    console.log(`Đã sao lưu ${r.file} (${r.rows} dòng, ${r.filesCopied} file đính kèm mới).`);
  }
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error("Lỗi:", e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
