import { NextResponse } from "next/server";
import { checkStorageAvailability, scenarioStorageMode } from "@/lib/scenarios";

export const runtime = "nodejs";

export async function GET() {
  try {
    await checkStorageAvailability();
    return NextResponse.json({
      status: "ok",
      service: "CloudWise",
      storage: scenarioStorageMode(),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Scenario storage health check failed:", error);
    return NextResponse.json({
      status: "degraded",
      service: "CloudWise",
      storage: scenarioStorageMode(),
      timestamp: new Date().toISOString(),
    }, { status: 503 });
  }
}
