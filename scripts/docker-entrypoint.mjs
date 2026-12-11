import { execSync, spawn } from "node:child_process";

const port = process.env.PORT || "8080";
const host = process.env.HOSTNAME || "0.0.0.0";
const dbUrl = (process.env.DATABASE_URL || "").trim().toLowerCase();
const isPostgres = dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://");

function runStartupStep(cmd) {
  console.log(`[entrypoint] Running: ${cmd}`);
  execSync(cmd, { stdio: "inherit" });
}

if (isPostgres) {
  console.log("[entrypoint] PostgreSQL DATABASE_URL detected — syncing schema and ensuring initial seed...");
  runStartupStep("npx prisma db push --skip-generate");
  runStartupStep("node prisma/seed.js");
} else {
  console.log("[entrypoint] SQLite mode detected — using bundled/local database.");
}

const server = spawn("npm", ["run", "start", "--", "-p", port, "-H", host], {
  stdio: "inherit",
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    server.kill(sig);
  });
}

server.on("exit", (code) => {
  process.exit(code ?? 0);
});
