import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import nextEnv from "@next/env";
import { neon } from "@neondatabase/serverless";

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

const connectionString = process.env.DATABASE_URL;
if (!connectionString?.trim()) {
  console.error("DATABASE_URL is required to run database migrations.");
  process.exitCode = 1;
} else {
  try {
    const sql = neon(connectionString.trim());
    await sql`SELECT 1`;
    await sql`
      CREATE TABLE IF NOT EXISTS cloudwise_schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;

    const migrationsDirectory = path.join(process.cwd(), "db", "migrations");
    const migrationFiles = (await readdir(migrationsDirectory))
      .filter((name) => /^\d+_[\w-]+\.sql$/.test(name))
      .sort();
    const appliedRows = await sql`SELECT name FROM cloudwise_schema_migrations`;
    const applied = new Set(appliedRows.map((row) => String(row.name)));

    for (const name of migrationFiles) {
      if (applied.has(name)) continue;
      const contents = await readFile(path.join(migrationsDirectory, name), "utf8");
      const statements = contents
        .split(";")
        .map((statement) => statement.trim())
        .filter(Boolean);
      if (statements.length === 0) continue;

      await sql.transaction([
        ...statements.map((statement) => sql(statement)),
        sql`INSERT INTO cloudwise_schema_migrations (name) VALUES (${name})`,
      ]);
      console.info(`Applied ${name}`);
    }

    console.info(`Neon migrations complete (${migrationFiles.length} migration(s) checked).`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown database error.";
    console.error(`Neon migration failed: ${message.replace(connectionString, "[redacted]")}`);
    process.exitCode = 1;
  }
}
