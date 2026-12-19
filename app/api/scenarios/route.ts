import { NextResponse } from "next/server";
import { calculateEstimate } from "@/lib/estimate";
import { listScenarios, saveScenario, scenarioStorageMode } from "@/lib/scenarios";
import { estimateSchema, scenarioSchema } from "@/lib/validation";
import { snapshotWorkload, workloadsEqual } from "@/lib/workload";

export const runtime = "nodejs";

export async function GET() {
  try {
    const scenarios = await listScenarios();
    return NextResponse.json(
      { scenarios, storage: scenarioStorageMode() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Failed to load saved scenarios:", error);
    return NextResponse.json({ error: "Could not load scenarios. Check the database configuration." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = scenarioSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({
      error: "Scenario is invalid.",
      details: parsed.error.flatten(),
    }, { status: 400 });
  }
  const input = snapshotWorkload(parsed.data.input);
  if (!workloadsEqual(input, parsed.data.estimate.input)) {
    return NextResponse.json({
      error: "Estimate input does not match the scenario workload. Recalculate before saving.",
    }, { status: 409 });
  }
  const recalculated = estimateSchema.safeParse(calculateEstimate(input));
  if (!recalculated.success) {
    console.error("Server-generated estimate failed validation:", recalculated.error.flatten());
    return NextResponse.json({ error: "Could not validate the calculated estimate." }, { status: 500 });
  }
  try {
    const saved = await saveScenario(parsed.data.name, input, recalculated.data);
    return NextResponse.json(
      { scenario: saved, storage: scenarioStorageMode() },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Failed to save scenario:", error);
    return NextResponse.json({ error: "Could not save scenario. Check the database configuration and try again." }, { status: 500 });
  }
}
