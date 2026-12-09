import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const pkgPath = path.join(root, "package.json");
const tauriConfPath = path.join(root, "src-tauri", "tauri.conf.json");
const cargoPath = path.join(root, "src-tauri", "Cargo.toml");

const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
const rawVer = String(process.env.PANTHEON_VERSION || process.argv[2] || pkg.version || "1.0.0")
  .trim()
  .replace(/^v/i, "");

if (!rawVer) {
  throw new Error("Geçerli bir sürüm numarası bulunamadı.");
}

if (pkg.version !== rawVer) {
  pkg.version = rawVer;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");
}

if (fs.existsSync(tauriConfPath)) {
  const conf = JSON.parse(fs.readFileSync(tauriConfPath, "utf8"));
  if (conf.version !== rawVer) {
    conf.version = rawVer;
    fs.writeFileSync(tauriConfPath, JSON.stringify(conf, null, 2) + "\n", "utf8");
  }
}

if (fs.existsSync(cargoPath)) {
  let cargo = fs.readFileSync(cargoPath, "utf8");
  cargo = cargo.replace(
    /(\[package\][\s\S]*?^version\s*=\s*")[^"]*(")/m,
    `$1${rawVer}$2`
  );
  fs.writeFileSync(cargoPath, cargo, "utf8");
}

console.log("[sync-version] Sürüm eşitlendi:", rawVer);
