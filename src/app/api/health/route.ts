import { NextResponse } from "next/server";

import { db } from "@/server/db";
import { log } from "@/server/logger";

/**
 * Liveness and database check for uptime monitors: 200 when the app can reach Postgres, 503
 * when it cannot. Reveals nothing beyond that.
 */
export async function GET(): Promise<NextResponse> {
  try {
    await db().$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    log.error("health.database-unreachable", error);
    return NextResponse.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
