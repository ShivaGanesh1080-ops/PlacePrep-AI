import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isPostgresDatabaseUrl } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const engine = isPostgresDatabaseUrl() ? "postgresql" : "sqlite";

  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({
      status: "ok",
      database: "connected",
      engine,
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Healthcheck DB connectivity error:", err);
    return NextResponse.json(
      {
        status: "error",
        database: "disconnected",
        engine,
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
