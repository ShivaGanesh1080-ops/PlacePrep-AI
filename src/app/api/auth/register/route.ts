import { NextResponse } from "next/server";
import { registerStudentAccount } from "@/lib/auth-registration";
import { checkRateLimit, getClientIp, rateLimitErrorResponse } from "@/lib/rate-limit";

/**
 * Compatibility registration endpoint sharing Zod validation + bcrypt creation
 * with /api/auth/signup. Session tokens are issued exclusively via NextAuth.
 */
export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`signup:${ip}`, 10, 15 * 60_000);
    if (!rate.allowed) {
      return rateLimitErrorResponse(
        rate.retryAfterSec,
        `Too many registration attempts. Please retry in ${rate.retryAfterSec}s.`
      );
    }

    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json(
        { detail: "Invalid request payload. Expected JSON body." },
        { status: 400 }
      );
    }

    const result = await registerStudentAccount(body);
    if (!result.ok) {
      return NextResponse.json(
        { detail: result.message, error: result.message },
        { status: result.status }
      );
    }

    return NextResponse.json(
      {
        success: true,
        role: result.user.role.toLowerCase(),
        name: result.user.name,
        user: result.user,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Register endpoint error:", error);
    return NextResponse.json(
      { detail: "Internal server error. Please try again later." },
      { status: 500 }
    );
  }
}
