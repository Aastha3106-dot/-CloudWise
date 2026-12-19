import { z } from "zod";

export const workloadSchema = z.object({
  expectedUsers: z.number().int().min(1).max(10_000_000),
  trafficProfile: z.array(z.number().min(0).max(100_000)).length(24),
  storageGb: z.number().min(0).max(10_000_000),
  monthlyTransferGb: z.number().min(0).max(10_000_000),
  operatingSystem: z.enum(["linux", "windows", "custom"]),
  campusResidency: z.boolean(),
});

const costOptionSchema = z.object({
  id: z.enum(["iaasOnDemand", "iaasReserved", "paas", "saas", "onPremise"]),
  name: z.string(),
  totalMonthly: z.number().finite().nonnegative(),
  computeMonthly: z.number().finite().nonnegative(),
  storageMonthly: z.number().finite().nonnegative(),
  transferMonthly: z.number().finite().nonnegative(),
  assumptions: z.array(z.string()),
});

const autoscalingHourSchema = z.object({
  hour: z.string(),
  demandRps: z.number().finite().nonnegative(),
  requiredInstances: z.number().int().positive(),
  actualInstances: z.number().int().positive(),
  utilizationPercent: z.number().finite().nonnegative(),
});

const estimateSchema = z.object({
  generatedAt: z.string().datetime(),
  input: workloadSchema,
  peakRequestsPerSecond: z.number().finite().nonnegative(),
  averageRequestsPerSecond: z.number().finite().nonnegative(),
  recommendation: z.object({
    serviceModel: z.enum(["IaaS", "PaaS", "SaaS"]),
    deploymentModel: z.enum(["Public cloud", "Hybrid cloud", "Private cloud"]),
    serviceModelReason: z.string(),
    deploymentModelReason: z.string(),
    additionalReasons: z.array(z.string()),
  }),
  costs: z.array(costOptionSchema).length(5),
  autoscaling: z.object({
    instanceCapacityRps: z.number().finite().positive(),
    targetUtilizationPercent: z.number().finite().positive(),
    slaBreachHours: z.number().int().nonnegative(),
    overProvisionedInstanceHours: z.number().finite().nonnegative(),
    autoscaledInstanceHours: z.number().finite().nonnegative(),
    fixedPeakInstances: z.number().int().positive(),
    fixedPeakInstanceHours: z.number().finite().nonnegative(),
    instanceHoursSaved: z.number().finite().nonnegative(),
    hourly: z.array(autoscalingHourSchema).length(24),
  }),
  methodology: z.array(z.string()),
});

export const scenarioSchema = z.object({
  name: z.string().trim().min(1).max(80),
  input: workloadSchema,
  estimate: estimateSchema,
});

export const savedScenarioSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  createdAt: z.string().datetime(),
  input: workloadSchema,
  estimate: estimateSchema,
});

export { estimateSchema };
