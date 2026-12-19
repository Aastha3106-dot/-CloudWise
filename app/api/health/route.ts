import { NextResponse } from "next/server";
import { checkStorageAvailability, scenarioStorageMode } from "@/lib/scenarios";

export const runtime = "nodejs";

export async function GET() {
  const response = (status: "ok" | "degraded") => ({
    status,
    roll_no: process.env.HEALTH_ROLL_NO ?? "",
    problem: "CloudWise",
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "",
    service: "CloudWise",
    storage: scenarioStorageMode(),
    timestamp: new Date().toISOString(),
  });

  try {
    await checkStorageAvailability();
    return NextResponse.json(response("ok"));
  } catch (error) {
    console.error("Scenario storage health check failed:", error);
    return NextResponse.json(response("degraded"), { status: 503 });
  }
}
