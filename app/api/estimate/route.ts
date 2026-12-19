import { NextResponse } from "next/server";
import { calculateEstimate } from "@/lib/estimate";
import { workloadSchema } from "@/lib/validation";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = workloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({
      error: "Workload input is invalid.",
      details: parsed.error.flatten(),
    }, { status: 400 });
  }
  return NextResponse.json(calculateEstimate(parsed.data));
}
