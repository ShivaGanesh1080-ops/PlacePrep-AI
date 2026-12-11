#!/usr/bin/env node
/**
 * Switches Prisma datasource provider in prisma/schema.prisma between sqlite and postgresql,
 * then runs `npx prisma generate`.
 *
 * Usage:
 *   node scripts/switch-db.mjs postgres
 *   node scripts/switch-db.mjs sqlite
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const mode = (process.argv[2] || "").toLowerCase().trim();
const rootDir = process.cwd();
const schemaPath = path.join(rootDir, "prisma", "schema.prisma");

if (!["postgres", "postgresql", "sqlite"].includes(mode)) {
  console.error("Usage: node scripts/switch-db.mjs <postgres|sqlite>");
  process.exit(1);
}

const targetProvider = mode === "sqlite" ? "sqlite" : "postgresql";
const schema = fs.readFileSync(schemaPath, "utf-8");
const updated = schema.replace(
  /(datasource\s+db\s*\{[\s\S]*?provider\s*=\s*")[^"]+(")/,
  `$1${targetProvider}$2`
);

if (updated === schema) {
  console.log(`prisma/schema.prisma is already configured for "${targetProvider}".`);
} else {
  fs.writeFileSync(schemaPath, updated, "utf-8");
  console.log(`Switched prisma/schema.prisma provider -> "${targetProvider}".`);
}

if (!process.argv.includes("--no-generate")) {
  execSync("npx prisma generate", { stdio: "inherit", cwd: rootDir });
}
