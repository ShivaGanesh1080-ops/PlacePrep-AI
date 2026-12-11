import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp, rateLimitErrorResponse } from "@/lib/rate-limit";

const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Valid email is required."),
  password: z.string().min(1, "Password is required."),
});

/**
 * Credential verification endpoint. Sessions are issued exclusively through
 * NextAuth (/api/auth/callback/credentials); unsigned bearer tokens are not minted.
 */
export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`login:${ip}`, 20, 15 * 60_000);
    if (!rate.allowed) {
      return rateLimitErrorResponse(
        rate.retryAfterSec,
        `Too many login attempts. Please retry in ${rate.retryAfterSec}s.`
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { detail: parsed.error.issues[0]?.message || "Email and password are required." },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return NextResponse.json({ detail: "Invalid email or password" }, { status: 401 });
    }

    return NextResponse.json({
      success: true,
      role: user.role.toLowerCase(),
      name: user.name,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login endpoint error:", error);
    return NextResponse.json(
      { detail: "Internal server error. Please try again later." },
      { status: 500 }
    );
  }
}
