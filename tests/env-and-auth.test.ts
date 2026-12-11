import { afterEach, describe, expect, it, vi } from "vitest";
import { getAuthSecret, isPostgresDatabaseUrl } from "@/lib/env";
import { RegisterStudentSchema } from "@/lib/auth-registration";

describe("env and auth secret guards", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("detects PostgreSQL connection URLs accurately", () => {
    expect(isPostgresDatabaseUrl("postgresql://user:pass@host/db")).toBe(true);
    expect(isPostgresDatabaseUrl("postgres://user:pass@host/db")).toBe(true);
    expect(isPostgresDatabaseUrl("file:./dev.db")).toBe(false);
    expect(isPostgresDatabaseUrl("")).toBe(false);
  });

  it("throws in production strict/PostgreSQL runtime when NEXTAUTH_SECRET is missing or placeholder", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("DATABASE_URL", "postgresql://user:pass@localhost:5432/placeprep");
    vi.stubEnv("NEXTAUTH_SECRET", "your-secret-key-change-in-production");

    expect(() => getAuthSecret()).toThrow(/NEXTAUTH_SECRET/);
  });

  it("returns configured strong NEXTAUTH_SECRET in PostgreSQL production runtime", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("DATABASE_URL", "postgresql://user:pass@localhost:5432/placeprep");
    vi.stubEnv("NEXTAUTH_SECRET", "a-very-strong-random-32-byte-secret-value");

    expect(getAuthSecret()).toBe("a-very-strong-random-32-byte-secret-value");
  });

  it("validates and normalizes student registration payloads via Zod", () => {
    const valid = RegisterStudentSchema.safeParse({
      name: "  Shiva Ganesh  ",
      email: "  SHIVA@Example.COM ",
      password: "password123",
    });

    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.name).toBe("Shiva Ganesh");
      expect(valid.data.email).toBe("shiva@example.com");
    }

    const shortPass = RegisterStudentSchema.safeParse({
      name: "Shiva",
      email: "shiva@example.com",
      password: "123",
    });
    expect(shortPass.success).toBe(false);
  });
});
