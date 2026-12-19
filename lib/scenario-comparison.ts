import type { CostOption, Estimate, SavedScenario } from "@/lib/types";

export type ScenarioComparisonColumn = {
  id: string;
  name: string;
  peakRps: number;
  expectedUsers: number;
  lowestMonthlyCost: number;
  serviceModel: Estimate["recommendation"]["serviceModel"];
  deploymentModel: Estimate["recommendation"]["deploymentModel"];
  slaBreachHours: number;
  autoscaledInstanceHours: number;
  costs: CostOption[];
};

export function buildScenarioComparison(
  scenarios: SavedScenario[],
  selectedIds: string[],
): ScenarioComparisonColumn[] {
  const scenariosById = new Map(scenarios.map((scenario) => [scenario.id, scenario]));
  return selectedIds.flatMap((id) => {
    const scenario = scenariosById.get(id);
    if (!scenario) return [];
    return [{
      id: scenario.id,
      name: scenario.name,
      peakRps: scenario.estimate.peakRequestsPerSecond,
      expectedUsers: scenario.input.expectedUsers,
      lowestMonthlyCost: Math.min(...scenario.estimate.costs.map((cost) => cost.totalMonthly)),
      serviceModel: scenario.estimate.recommendation.serviceModel,
      deploymentModel: scenario.estimate.recommendation.deploymentModel,
      slaBreachHours: scenario.estimate.autoscaling.slaBreachHours,
      autoscaledInstanceHours: scenario.estimate.autoscaling.autoscaledInstanceHours,
      costs: scenario.estimate.costs,
    }];
  });
}
