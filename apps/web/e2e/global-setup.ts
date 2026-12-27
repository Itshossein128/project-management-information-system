import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { E2E_AUTH_CACHE_PATH } from "./helpers/auth";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

export default async function globalSetup() {
  fs.rmSync(E2E_AUTH_CACHE_PATH, { force: true });
  execSync("bash ./django.sh migrate --noinput && bash ./django.sh seed_e2e", {
    cwd: path.join(repoRoot, "apps/api"),
    stdio: "inherit",
    env: process.env,
  });
}
