const fs = require("node:fs");
const { spawnSync } = require("node:child_process");
const python =
  process.platform === "win32" ? ".lexicon-env/Scripts/python.exe" : ".lexicon-env/bin/python";
const result = spawnSync(
  fs.existsSync(python) ? python : "python",
  ["-u", "tools/lexicon/build.py", ...process.argv.slice(2)],
  { stdio: "inherit" },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
