import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import type { NeonQueryFunction } from "@neondatabase/serverless";
import type { SavedScenario, WorkloadInput, Estimate } from "@/lib/types";
import { savedScenarioSchema } from "@/lib/validation";
import { workloadsEqual } from "@/lib/workload";

const localFile = path.join(process.cwd(), ".data", "scenarios.json");
type NeonClient = NeonQueryFunction<false, false>;

let cachedConnectionString: string | undefined;
let cachedClient: NeonClient | undefined;

function parseSavedScenario(value: unknown): SavedScenario {
  const parsed = savedScenarioSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error("A saved scenario has an invalid persisted format.");
  }
  if (!workloadsEqual(parsed.data.input, parsed.data.estimate.input)) {
    throw new Error("A saved scenario has inconsistent workload and estimate data.");
  }
  return parsed.data;
}

function scenarioFromRow(row: Record<string, unknown>): SavedScenario {
  const createdAt = new Date(String(row.created_at));
  if (Number.isNaN(createdAt.getTime())) {
    throw new Error("A saved scenario has an invalid timestamp.");
  }
  return parseSavedScenario({
    id: String(row.id),
    name: row.name,
    createdAt: createdAt.toISOString(),
    input: row.input,
    estimate: row.estimate,
  });
}

async function localScenarios(): Promise<SavedScenario[]> {
  try {
    const contents = await readFile(localFile, "utf8");
    const parsed: unknown = JSON.parse(contents);
    if (!Array.isArray(parsed)) {
      throw new Error("Local scenario storage has an invalid format.");
    }
    return parsed.map(parseSavedScenario);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

function database() {
  const configuredUrl = process.env.DATABASE_URL;
  if (configuredUrl === undefined || configuredUrl === "") return null;
  const connectionString = configuredUrl.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL is set but empty.");
  }
  if (!/^postgres(?:ql)?:\/\//i.test(connectionString)) {
    throw new Error("DATABASE_URL must be a PostgreSQL connection string.");
  }
  if (cachedClient && cachedConnectionString === connectionString) return cachedClient;
  cachedConnectionString = connectionString;
  cachedClient = neon(connectionString);
  return cachedClient;
}

export function scenarioStorageMode(): "postgresql" | "local demo file" {
  return process.env.DATABASE_URL ? "postgresql" : "local demo file";
}

export async function checkStorageAvailability(): Promise<void> {
  const sql = database();
  if (sql) await sql`SELECT id FROM cloudwise_scenarios LIMIT 0`;
}

export async function listScenarios(): Promise<SavedScenario[]> {
  const sql = database();
  if (!sql) {
    return (await localScenarios()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  const rows = await sql`
    SELECT id, name, created_at, input, estimate
    FROM cloudwise_scenarios
    ORDER BY created_at DESC
    LIMIT 100
  `;
  return rows.map((row) => scenarioFromRow(row));
}

export async function getScenario(id: string): Promise<SavedScenario | null> {
  const sql = database();
  if (!sql) {
    return (await localScenarios()).find((scenario) => scenario.id === id) ?? null;
  }
  const rows = await sql`
    SELECT id, name, created_at, input, estimate
    FROM cloudwise_scenarios
    WHERE id = ${id}
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  return scenarioFromRow(row);
}

export async function saveScenario(
  name: string,
  input: WorkloadInput,
  estimate: Estimate,
): Promise<SavedScenario> {
  const scenario: SavedScenario = {
    id: randomUUID(),
    name,
    createdAt: new Date().toISOString(),
    input,
    estimate,
  };
  const sql = database();
  if (sql) {
    const rows = await sql`
      INSERT INTO cloudwise_scenarios (id, name, input, estimate)
      VALUES (
        ${scenario.id},
        ${scenario.name},
        ${JSON.stringify(scenario.input)}::jsonb,
        ${JSON.stringify(scenario.estimate)}::jsonb
      )
      RETURNING id, name, created_at, input, estimate
    `;
    if (!rows[0]) throw new Error("Database did not return the saved scenario.");
    return scenarioFromRow(rows[0]);
  }
  const scenarios = await localScenarios();
  scenarios.push(scenario);
  await mkdir(path.dirname(localFile), { recursive: true });
  await writeFile(localFile, JSON.stringify(scenarios, null, 2), "utf8");
  return scenario;
}
