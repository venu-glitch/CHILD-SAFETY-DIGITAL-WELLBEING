import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const extDir = path.resolve(import.meta.dirname, "..");
const distDir = path.join(extDir, "dist");
const outZip = path.join(distDir, "kids-safe-algo-chrome.zip");

const FILES_TO_PACKAGE = [
  "manifest.json",
  "background.js",
  "classifier-local.js",
  "content-youtube.js",
  "popup.html",
  "popup.js",
  "icons/icon16.png",
  "icons/icon48.png",
  "icons/icon128.png",
];

// Validate manifest JSON and JS syntax before packaging
JSON.parse(fs.readFileSync(path.join(extDir, "manifest.json"), "utf8"));
for (const jsFile of ["background.js", "classifier-local.js", "content-youtube.js", "popup.js"]) {
  execFileSync(process.execPath, ["--check", path.join(extDir, jsFile)], { stdio: "inherit" });
}

fs.mkdirSync(distDir, { recursive: true });
if (fs.existsSync(outZip)) fs.unlinkSync(outZip);

// Build clean zip using Python's built-in zipfile module (zero external OS dependencies)
const pyScript = `
import zipfile, os, sys
ext_dir, out_zip = sys.argv[1], sys.argv[2]
files = sys.argv[3:]
with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED) as zf:
    for rel in files:
        zf.write(os.path.join(ext_dir, rel), rel)
print(f"Packaged {len(files)} files -> {out_zip}")
`;
execFileSync("python3", ["-c", pyScript, extDir, outZip, ...FILES_TO_PACKAGE], { stdio: "inherit" });
