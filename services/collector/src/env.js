// Imported first so env is loaded before any module reads process.env.
// dotenv never overrides set keys: service .env wins, repo-root .env is the fallback.
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

for (const rel of ["../.env", "../../../.env"]) {
  dotenv.config({ path: fileURLToPath(new URL(rel, import.meta.url)) });
}
