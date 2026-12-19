import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { calculateEstimate } from "@/lib/estimate";
import { buildScenarioComparison } from "@/lib/scenario-comparison";
import type { SavedScenario, WorkloadInput } from "@/lib/types";

function workload(peakAtSixteen: number): WorkloadInput {
  const trafficProfile = [
    18, 14, 12, 10, 12, 20, 35, 55, 72, 86, 92, 96,
    88, 82, 90, 104, 112, 98, 76, 62, 54, 42, 30, 22,
  ];
  trafficProfile[16] = peakAtSixteen;
  return {
    expectedUsers: 1200,
    trafficProfile,
    storageGb: 250,
    monthlyTransferGb: 1800,
    operatingSystem: "linux",
    campusResidency: false,
  };
}

test("saved scenario IDs preserve independent workloads through retrieval and comparison", async () => {
  const originalCwd = process.cwd();
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const originalHealthRollNo = process.env.HEALTH_ROLL_NO;
  const originalCommitSha = process.env.VERCEL_GIT_COMMIT_SHA;
  const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "cloudwise-scenario-test-"));
  delete process.env.DATABASE_URL;
  process.env.HEALTH_ROLL_NO = "TEST-ROLL";
  process.env.VERCEL_GIT_COMMIT_SHA = "test-commit-sha";

  try {
    process.chdir(temporaryDirectory);
    const scenarioApi = await import("../app/api/scenarios/route");
    const scenarioByIdApi = await import("../app/api/scenarios/[id]/route");
    const apiHealth = await import("../app/api/health/route");
    const rootHealth = await import("../app/health/route");
    const workloadA = workload(112);
    const workloadB = workload(350);

    async function save(name: string, input: WorkloadInput, tamperClientEstimate = false) {
      const estimate = calculateEstimate(input);
      if (tamperClientEstimate) {
        estimate.costs[0] = { ...estimate.costs[0], totalMonthly: 0 };
      }
      const response = await scenarioApi.POST(new Request("http://localhost/api/scenarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, input, estimate }),
      }));
      assert.equal(response.status, 201);
      return (await response.json()).scenario as SavedScenario;
    }

    const scenarioA = await save("Scenario A — 112 RPS", workloadA);
    const scenarioB = await save("Scenario B — 350 RPS", workloadB, true);
    assert.notEqual(scenarioA.id, scenarioB.id);

    const [listResponse, responseA, responseB] = await Promise.all([
      scenarioApi.GET(),
      scenarioByIdApi.GET(new Request(`http://localhost/api/scenarios/${scenarioA.id}`), {
        params: Promise.resolve({ id: scenarioA.id }),
      }),
      scenarioByIdApi.GET(new Request(`http://localhost/api/scenarios/${scenarioB.id}`), {
        params: Promise.resolve({ id: scenarioB.id }),
      }),
    ]);
    assert.equal(listResponse.status, 200);
    assert.equal(responseA.status, 200);
    assert.equal(responseB.status, 200);

    const listed = (await listResponse.json()).scenarios as SavedScenario[];
    const retrievedA = (await responseA.json()).scenario as SavedScenario;
    const retrievedB = (await responseB.json()).scenario as SavedScenario;
    assert.deepEqual(retrievedA.input, workloadA);
    assert.deepEqual(retrievedB.input, workloadB);
    assert.deepEqual(retrievedA.estimate.input, workloadA);
    assert.deepEqual(retrievedB.estimate.input, workloadB);
    assert.equal(retrievedA.estimate.peakRequestsPerSecond, 112);
    assert.equal(retrievedB.estimate.peakRequestsPerSecond, 350);
    assert.equal(retrievedA.estimate.autoscaling.slaBreachHours, 0);
    assert.equal(retrievedB.estimate.autoscaling.slaBreachHours, 1);
    assert.equal(
      retrievedB.estimate.costs.find((cost) => cost.id === "iaasOnDemand")?.totalMonthly,
      21020,
      "server must persist its recalculation, not the client-supplied estimate",
    );

    const comparison = buildScenarioComparison(listed, [scenarioB.id, scenarioA.id]);
    assert.deepEqual(comparison.map((scenario) => scenario.id), [scenarioB.id, scenarioA.id]);
    assert.deepEqual(comparison.map((scenario) => scenario.peakRps), [350, 112]);
    assert.deepEqual(comparison.map((scenario) => scenario.slaBreachHours), [1, 0]);
    assert.deepEqual(comparison.map((scenario) => (
      scenario.costs.find((cost) => cost.id === "iaasReserved")?.totalMonthly
    )), [16412, 12956]);

    const [apiHealthResponse, rootHealthResponse] = await Promise.all([
      apiHealth.GET(),
      rootHealth.GET(),
    ]);
    assert.equal(apiHealthResponse.status, rootHealthResponse.status);
    assert.equal(apiHealthResponse.status, 200);
    const [apiHealthBody, rootHealthBody] = await Promise.all([
      apiHealthResponse.json(),
      rootHealthResponse.json(),
    ]);
    assert.equal(apiHealthBody.status, "ok");
    assert.equal(apiHealthBody.roll_no, "TEST-ROLL");
    assert.equal(apiHealthBody.problem, "CloudWise");
    assert.equal(apiHealthBody.commit, "test-commit-sha");
    assert.deepEqual(
      { ...rootHealthBody, timestamp: undefined },
      { ...apiHealthBody, timestamp: undefined },
    );

    process.env.DATABASE_URL = "not-a-postgresql-url";
    const unavailableList = await scenarioApi.GET();
    assert.equal(unavailableList.status, 500, "configured database errors must not use local-file data");
    const [unavailableApiHealth, unavailableRootHealth] = await Promise.all([
      apiHealth.GET(),
      rootHealth.GET(),
    ]);
    assert.equal(unavailableApiHealth.status, 503);
    assert.equal(unavailableRootHealth.status, 503);
    const unavailableApiBody = await unavailableApiHealth.json();
    assert.equal(unavailableApiBody.status, "degraded");
    assert.equal(unavailableApiBody.roll_no, "TEST-ROLL");
    assert.equal(unavailableApiBody.problem, "CloudWise");
    assert.equal(unavailableApiBody.commit, "test-commit-sha");
    assert.deepEqual(
      { ...(await unavailableRootHealth.json()), timestamp: undefined },
      { ...unavailableApiBody, timestamp: undefined },
    );
  } finally {
    process.chdir(originalCwd);
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
    if (originalHealthRollNo === undefined) delete process.env.HEALTH_ROLL_NO;
    else process.env.HEALTH_ROLL_NO = originalHealthRollNo;
    if (originalCommitSha === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA;
    else process.env.VERCEL_GIT_COMMIT_SHA = originalCommitSha;
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});
