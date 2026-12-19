export type WorkloadInput = {
  expectedUsers: number;
  trafficProfile: number[];
  storageGb: number;
  monthlyTransferGb: number;
  operatingSystem: "linux" | "windows" | "custom";
  campusResidency: boolean;
};

export type CostOption = {
  id: "iaasOnDemand" | "iaasReserved" | "paas" | "saas" | "onPremise";
  name: string;
  totalMonthly: number;
  computeMonthly: number;
  storageMonthly: number;
  transferMonthly: number;
  assumptions: string[];
};

export type AutoscalingHour = {
  hour: string;
  demandRps: number;
  requiredInstances: number;
  actualInstances: number;
  utilizationPercent: number;
};

export type Estimate = {
  generatedAt: string;
  input: WorkloadInput;
  peakRequestsPerSecond: number;
  averageRequestsPerSecond: number;
  recommendation: {
    serviceModel: "IaaS" | "PaaS" | "SaaS";
    deploymentModel: "Public cloud" | "Hybrid cloud" | "Private cloud";
    serviceModelReason: string;
    deploymentModelReason: string;
    additionalReasons: string[];
  };
  costs: CostOption[];
  autoscaling: {
    instanceCapacityRps: number;
    targetUtilizationPercent: number;
    slaBreachHours: number;
    overProvisionedInstanceHours: number;
    autoscaledInstanceHours: number;
    fixedPeakInstances: number;
    fixedPeakInstanceHours: number;
    instanceHoursSaved: number;
    hourly: AutoscalingHour[];
  };
  methodology: string[];
};

export type SavedScenario = {
  id: string;
  name: string;
  createdAt: string;
  input: WorkloadInput;
  estimate: Estimate;
};
