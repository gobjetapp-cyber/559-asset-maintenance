// Thử tải: giả lập nhiều người dùng mở phần mềm cùng lúc, đo thời gian phản hồi.
// Cách dùng: node scripts/thu-tai.mjs <địa chỉ> <tên đăng nhập> <mật khẩu> [số người=30] [số giây=30]
// Ví dụ:     node scripts/thu-tai.mjs http://localhost:3000 admin MatKhau 30 30
const [base = "http://localhost:3000", user, pass, nUsers = "30", secs = "30"] = process.argv.slice(2);
if (!user || !pass) {
  console.log("Dùng: node scripts/thu-tai.mjs <địa chỉ> <tên đăng nhập> <mật khẩu> [số người] [số giây]");
  process.exit(1);
}
const login = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: user, password: pass }) });
if (!login.ok) throw new Error(`Đăng nhập lỗi ${login.status}`);
const cookie = login.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

// Những trang người dùng hay mở nhất
const paths = [
  "/", "/api/auth/me", "/api/dashboard", "/api/assets?page=1&pageSize=20", "/api/assets?q=may&page=1&pageSize=20", "/api/tasks?page=1&pageSize=20",
  "/api/repairs?page=1&pageSize=20", "/api/parts?page=1&pageSize=25", "/api/tools?page=1&pageSize=25", "/api/notifications", "/api/calendar?from=" + new Date().toISOString().slice(0, 8) + "01&to=" + new Date().toISOString().slice(0, 8) + "28",
  "/api/reports", "/tai-san", "/viec-bao-tri",
];
const times = [];
const byPath = new Map();
let errors = 0;
const until = Date.now() + Number(secs) * 1000;
async function worker(i) {
  let k = i;
  while (Date.now() < until) {
    const p = paths[k++ % paths.length];
    const t = performance.now();
    try {
      const r = await fetch(base + p, { headers: { cookie } });
      await r.arrayBuffer();
      if (!r.ok) errors++;
    } catch {
      errors++;
    }
    const ms = performance.now() - t;
    times.push(ms);
    (byPath.get(p) ?? byPath.set(p, []).get(p)).push(ms);
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 700)); // người dùng thật nghỉ giữa các lần bấm
  }
}
console.log(`Giả lập ${nUsers} người dùng trong ${secs} giây…`);
await Promise.all(Array.from({ length: Number(nUsers) }, (_, i) => worker(i)));
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0; };
const f = (n) => `${Math.round(n)} ms`;
console.log(`Tổng ${times.length} lượt mở, lỗi ${errors}. Trung bình ${f(times.reduce((a, b) => a + b, 0) / times.length)}, 95% lượt dưới ${f(pct(times, 0.95))}, chậm nhất ${f(Math.max(...times))}`);
for (const [p, a] of byPath) console.log(`  ${p.padEnd(48)} 95%: ${f(pct(a, 0.95)).padStart(7)}   chậm nhất: ${f(Math.max(...a))}`);
