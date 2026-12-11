import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const distDir = path.join(root, "dist");

const BUILD_ONLY_ASSETS = new Set([
  "icon-only.png",
  "icon-foreground.png",
  "icon-background.png",
  "splash.png",
  "splash-dark.png",
]);

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    const isAssetsRoot = path.basename(src) === "assets";
    for (const entry of fs.readdirSync(src)) {
      if (isAssetsRoot && BUILD_ONLY_ASSETS.has(entry)) continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

for (const item of ["index.html", "css", "js", "assets"]) {
  const srcPath = path.join(root, item);
  if (fs.existsSync(srcPath)) {
    copyRecursive(srcPath, path.join(distDir, item));
  }
}

// İsteğe bağlı: GitHub Actions'tan sürüm ve OTA manifest URL'si enjekte et
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const otaJsPath = path.join(distDir, "js", "26-native-ota.js");
if (fs.existsSync(otaJsPath)) {
  let code = fs.readFileSync(otaJsPath, "utf8");
  const ver = String(process.env.PANTHEON_VERSION || pkg.version || "1.0.0").trim().replace(/^v/i, "");
  code = code.replace(/const APP_VERSION = "[^"]*";/, `const APP_VERSION = "${ver}";`);
  if (process.env.OTA_MANIFEST_URL) {
    const safeUrl = process.env.OTA_MANIFEST_URL.replace(/"/g, '\\"');
    code = code.replace(/const DEFAULT_OTA_MANIFEST_URL = "[^"]*";/, `const DEFAULT_OTA_MANIFEST_URL = "${safeUrl}";`);
  }
  if (process.env.WINDOWS_RELEASE_URL) {
    const safeWinUrl = process.env.WINDOWS_RELEASE_URL.replace(/"/g, '\\"');
    code = code.replace(/const DEFAULT_WINDOWS_RELEASE_URL = "[^"]*";/, `const DEFAULT_WINDOWS_RELEASE_URL = "${safeWinUrl}";`);
  }
  fs.writeFileSync(otaJsPath, code, "utf8");
}

console.log("dist/ hazır:", distDir);
