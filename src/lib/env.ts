const KNOWN_PLACEHOLDER_SECRETS = new Set([
  "",
  "your-secret-key-change-in-production",
  "placeprep-ai-production-super-secret-key-32chars-fallback-secure-2026",
]);

const LEGACY_TRANSITIONAL_SECRET =
  "placeprep-ai-production-super-secret-key-32chars-fallback-secure-2026";

let warnedMissingSecret = false;

export function isPostgresDatabaseUrl(url: string | undefined = process.env.DATABASE_URL): boolean {
  if (!url) return false;
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith("postgres://") || trimmed.startsWith("postgresql://");
}

export function isStrictSecretEnforcementEnabled(): boolean {
  return (
    process.env.STRICT_ENV === "true" ||
    isPostgresDatabaseUrl(process.env.DATABASE_URL)
  );
}

export function getAuthSecret(): string {
  const configured = process.env.NEXTAUTH_SECRET?.trim() || "";
  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
  const isTestEnv = process.env.NODE_ENV === "test";

  if (configured && !KNOWN_PLACEHOLDER_SECRETS.has(configured) && configured.length >= 16) {
    return configured;
  }

  if (configured && configured.length >= 16 && !isStrictSecretEnforcementEnabled()) {
    return configured;
  }

  if (
    process.env.NODE_ENV === "production" &&
    !isBuildPhase &&
    !isTestEnv &&
    isStrictSecretEnforcementEnabled()
  ) {
    throw new Error(
      "NEXTAUTH_SECRET must be set to a cryptographically strong value (>= 16 chars) in strict/PostgreSQL production mode."
    );
  }

  if (!warnedMissingSecret && process.env.NODE_ENV === "production" && !isBuildPhase && !isTestEnv) {
    warnedMissingSecret = true;
    console.error(
      "[SECURITY WARNING] NEXTAUTH_SECRET is missing or weak; using transitional fallback. Set NEXTAUTH_SECRET and Postgres DATABASE_URL on Cloud Run."
    );
  }

  return configured || LEGACY_TRANSITIONAL_SECRET;
}
