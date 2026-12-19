import { NextResponse } from "next/server";
import { getScenario } from "@/lib/scenarios";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const scenario = await getScenario(id);
    if (!scenario) return NextResponse.json({ error: "Scenario not found." }, { status: 404 });
    return NextResponse.json({ scenario }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to load scenario:", error);
    return NextResponse.json({ error: "Could not load scenario." }, { status: 500 });
  }
}
