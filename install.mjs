import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

export function digest(files) {
  const hash = createHash("sha256").update(
    [process.version, process.platform, process.arch].join("/"),
  );
  for (const file of files)
    hash.update(file).update("\0").update(readFileSync(file)).update("\0");
  return hash.digest("hex");
}

export function matches(path, hash) {
  return existsSync(path) && readFileSync(path, "utf8") === hash;
}

export function ensureInstall(cwd, required) {
  const stamp = join(cwd, "node_modules", ".syncut-installed");
  const hash = digest([
    "install.mjs",
    join(cwd, "package-lock.json"),
    join(cwd, "package.json"),
  ]);
  if (
    matches(stamp, hash) &&
    required.every((f) => existsSync(join(cwd, "node_modules", f)))
  )
    return;
  rmSync(stamp, { force: true });
  execFileSync(
    process.execPath,
    [
      process.env.npm_execpath,
      "ci",
      "--include=dev",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
    ],
    { cwd, stdio: "inherit" },
  );
  writeFileSync(stamp, hash);
}
