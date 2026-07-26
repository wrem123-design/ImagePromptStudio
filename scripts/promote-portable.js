const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const releaseDir = path.join(root, "release");

if (!fs.existsSync(releaseDir)) {
  console.error("release 폴더가 없습니다. 패키징이 먼저 성공해야 합니다.");
  process.exit(1);
}

const executables = fs
  .readdirSync(releaseDir)
  .filter((name) => name.toLowerCase().endsWith(".exe"));

if (executables.length === 0) {
  console.error("release 폴더에 portable exe가 없습니다.");
  process.exit(1);
}

for (const name of executables) {
  const from = path.join(releaseDir, name);
  const to = path.join(root, name);
  fs.copyFileSync(from, to);
  console.log(`실행 파일 루트 배치: ${name}`);
}
