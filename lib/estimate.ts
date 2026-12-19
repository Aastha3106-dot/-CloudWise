import type { AutoscalingHour, CostOption, Estimate, WorkloadInput } from "@/lib/types";

const HOURS_PER_MONTH = 720;
const STORAGE_RATE = 2;
const TRANSFER_RATE = 5;
const PAA_S_INSTANCE_RATE = 6;
const PAA_S_CAPACITY = 150;
const TARGET_UTILIZATION = 0.7;

type VmTier = {
  name: string;
  hourlyRate: number;
  capacityRps: number;
  vcpu: number;
  ramGb: number;
};

const VM_TIERS: VmTier[] = [
  { name: "Small", hourlyRate: 4, capacityRps: 100, vcpu: 2, ramGb: 4 },
  { name: "Medium", hourlyRate: 8, capacityRps: 200, vcpu: 4, ramGb: 8 },
  { name: "Large", hourlyRate: 16, capacityRps: 400, vcpu: 8, ramGb: 16 },
];

function money(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function selectVmFleet(peakRps: number): { tier: VmTier; count: number } {
  const required = Math.max(1, peakRps);
  return VM_TIERS
    .map((tier) => ({ tier, count: Math.max(1, Math.ceil(required / tier.capacityRps)) }))
    .sort((a, b) => a.count * a.tier.hourlyRate - b.count * b.tier.hourlyRate
      || a.count * a.tier.capacityRps - b.count * b.tier.capacityRps)[0];
}

function createCostOption(
  id: CostOption["id"],
  name: string,
  computeMonthly: number,
  storageMonthly: number,
  transferMonthly: number,
  assumptions: string[],
): CostOption {
  return {
    id,
    name,
    totalMonthly: money(computeMonthly + storageMonthly + transferMonthly),
    computeMonthly: money(computeMonthly),
    storageMonthly: money(storageMonthly),
    transferMonthly: money(transferMonthly),
    assumptions,
  };
}

function recommend(input: WorkloadInput, peakRps: number): Estimate["recommendation"] {
  const osNeedsDedicatedControl = input.operatingSystem !== "linux";
  const broadAudience = input.expectedUsers >= 500;
  let serviceModel: Estimate["recommendation"]["serviceModel"];
  let serviceModelReason: string;

  if (osNeedsDedicatedControl) {
    serviceModel = "IaaS";
    serviceModelReason = `Your ${input.operatingSystem === "windows" ? "Windows" : "custom"} OS requirement needs control over the virtual machine and operating system, which managed PaaS and SaaS do not provide.`;
  } else if (peakRps >= 150 || broadAudience || input.storageGb >= 500) {
    serviceModel = "PaaS";
    serviceModelReason = "A managed application platform fits the projected workload and storage while reducing the operating-system and runtime maintenance your team must manage.";
  } else {
    serviceModel = "SaaS";
    serviceModelReason = "For a modest Linux-compatible workload without a dedicated OS requirement, a ready-to-use SaaS service is the simplest operating model. Confirm that a suitable product exists before adopting it.";
  }

  let deploymentModel: Estimate["recommendation"]["deploymentModel"];
  let deploymentModelReason: string;
  if (input.campusResidency) {
    deploymentModel = "Hybrid cloud";
    deploymentModelReason = "Campus data residency is required. Keep regulated or residency-bound records in the campus environment and use cloud capacity only for workloads and data approved to leave campus.";
  } else if (input.operatingSystem === "custom" || input.expectedUsers >= 10_000) {
    deploymentModel = "Hybrid cloud";
    deploymentModelReason = "A custom platform or large user base benefits from retaining controlled legacy or sensitive components while using cloud services for elastic capacity.";
  } else {
    deploymentModel = "Public cloud";
    deploymentModelReason = "No campus-only data constraint was specified, so public cloud is the simplest deployment with elastic capacity and no infrastructure purchase.";
  }

  const additionalReasons = [
    `The traffic profile peaks at ${peakRps.toLocaleString("en-IN")} requests/second; capacity options are sized against this measured input.`,
    input.campusResidency
      ? "The fictional cost card does not include private connectivity, data-transfer restrictions, or campus infrastructure premiums."
      : "The cost estimate excludes taxes, support plans, backups, and provider-specific free-tier credits.",
  ];

  return { serviceModel, deploymentModel, serviceModelReason, deploymentModelReason, additionalReasons };
}

function simulateAutoscaling(traffic: number[]): Estimate["autoscaling"] {
  const hourly: AutoscalingHour[] = traffic.map((demandRps, index) => {
    const requiredInstances = Math.max(1, Math.ceil(demandRps / (PAA_S_CAPACITY * TARGET_UTILIZATION)));
    const previousRequired = index === 0
      ? 1
      : Math.max(1, Math.ceil(traffic[index - 1] / (PAA_S_CAPACITY * TARGET_UTILIZATION)));
    const actualInstances = index === 0
      ? 1
      : Math.min(requiredInstances, previousRequired);
    const utilizationPercent = actualInstances === 0
      ? 0
      : (demandRps / (actualInstances * PAA_S_CAPACITY)) * 100;
    return {
      hour: `${String(index).padStart(2, "0")}:00`,
      demandRps,
      requiredInstances,
      actualInstances,
      utilizationPercent: money(utilizationPercent),
    };
  });

  const peak = Math.max(...traffic);
  const fixedPeakInstances = Math.max(1, Math.ceil(peak / (PAA_S_CAPACITY * TARGET_UTILIZATION)));
  const autoscaledInstanceHours = hourly.reduce((sum, item) => sum + item.actualInstances, 0);
  const fixedPeakInstanceHours = fixedPeakInstances * 24;
  return {
    instanceCapacityRps: PAA_S_CAPACITY,
    targetUtilizationPercent: TARGET_UTILIZATION * 100,
    slaBreachHours: hourly.filter((item) => item.demandRps > item.actualInstances * PAA_S_CAPACITY).length,
    overProvisionedInstanceHours: money(hourly.reduce(
      (sum, item) => sum + Math.max(0, item.actualInstances - item.demandRps / PAA_S_CAPACITY), 0,
    )),
    autoscaledInstanceHours,
    fixedPeakInstances,
    fixedPeakInstanceHours,
    instanceHoursSaved: Math.max(0, fixedPeakInstanceHours - autoscaledInstanceHours),
    hourly,
  };
}

export function calculateEstimate(input: WorkloadInput): Estimate {
  const peak = Math.max(...input.trafficProfile);
  const average = input.trafficProfile.reduce((sum, value) => sum + value, 0) / 24;
  const vmFleet = selectVmFleet(peak);
  const storageMonthly = input.storageGb * STORAGE_RATE;
  const transferMonthly = input.monthlyTransferGb * TRANSFER_RATE;
  const vmCompute = vmFleet.count * vmFleet.tier.hourlyRate * HOURS_PER_MONTH;
  const reservedCompute = vmCompute * 0.6;
  const paasInstances = Math.max(1, Math.ceil(peak / PAA_S_CAPACITY));
  const paasCompute = paasInstances * PAA_S_INSTANCE_RATE * HOURS_PER_MONTH;
  const saasCompute = input.expectedUsers * 150;
  const onPremInstances = Math.max(1, Math.ceil(peak / 400));
  const onPremCompute = onPremInstances * (240_000 / 36 + 3_000);
  const costs: CostOption[] = [
    createCostOption("iaasOnDemand", "IaaS on-demand", vmCompute, storageMonthly, transferMonthly, [
      `${vmFleet.count} × ${vmFleet.tier.name} VM (${vmFleet.tier.vcpu} vCPU, ${vmFleet.tier.ramGb} GB RAM; ${vmFleet.tier.capacityRps} requests/second each)`,
      "Provisioned at the peak for all 720 monthly hours.",
    ]),
    createCostOption("iaasReserved", "IaaS reserved", reservedCompute, storageMonthly, transferMonthly, [
      `${vmFleet.count} × ${vmFleet.tier.name} VM reserved for 720 hours/month`,
      "40% discount applies to VM compute only.",
    ]),
    createCostOption("paas", "PaaS", paasCompute, storageMonthly, transferMonthly, [
      `${paasInstances} × PaaS instance at ₹6/hour (${PAA_S_CAPACITY} requests/second each)`,
      "Provisioned at the peak for all 720 monthly hours.",
    ]),
    createCostOption("saas", "SaaS", saasCompute, storageMonthly, transferMonthly, [
      `${input.expectedUsers.toLocaleString("en-IN")} users at ₹150/user/month`,
      "SaaS subscription is independent of request volume.",
    ]),
    createCostOption("onPremise", "On-premise", onPremCompute, storageMonthly, transferMonthly, [
      `${onPremInstances} × Large VM at ₹2,40,000 each, amortized over 36 months, plus ₹3,000/month maintenance and power per VM.`,
      "Storage and outbound transfer use the supplied rates for like-for-like comparison.",
    ]),
  ];

  return {
    generatedAt: new Date().toISOString(),
    input,
    peakRequestsPerSecond: peak,
    averageRequestsPerSecond: money(average),
    recommendation: recommend(input, peak),
    costs,
    autoscaling: simulateAutoscaling(input.trafficProfile),
    methodology: [
      "Hourly profile values are requests per second (RPS) sustained during that hour. Monthly compute uses the peak and assumes 720 hours.",
      "IaaS chooses the lowest-cost combination of Small, Medium, and Large fictional VMs that covers peak RPS; ties use the smallest provisioned capacity.",
      "Reserved IaaS discounts compute by 40%. PaaS and IaaS are peak-provisioned for the monthly cost comparison; SaaS is priced per expected user.",
      "Storage and outbound data transfer are added to every option at ₹2/GB/month and ₹5/GB respectively. On-premise uses the stated amortization and maintenance.",
      "Autoscaling uses 150 RPS per PaaS instance and targets 70% utilization: required instances = max(1, ceil(hourly RPS / 105)). A scale-up takes one hour; scale-down is immediate. At the first hour, one instance is available.",
      "An SLA breach hour means hourly demand exceeds actual autoscaled instance capacity (150 RPS per instance). Over-provisioning counts unused provisioned capacity as instance-hour equivalents (actual instance capacity minus demand). Fixed peak provisioning uses the peak 70%-target instance count for all 24 hours.",
      "These are deterministic planning estimates, not provider quotes; taxes, backups, support, network topology, application efficiency, and regulatory controls are excluded.",
    ],
  };
}
