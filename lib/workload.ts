import type { WorkloadInput } from "@/lib/types";

export function snapshotWorkload(input: WorkloadInput): WorkloadInput {
  return {
    ...input,
    trafficProfile: [...input.trafficProfile],
  };
}

export function workloadsEqual(left: WorkloadInput, right: WorkloadInput): boolean {
  return left.expectedUsers === right.expectedUsers
    && left.storageGb === right.storageGb
    && left.monthlyTransferGb === right.monthlyTransferGb
    && left.operatingSystem === right.operatingSystem
    && left.campusResidency === right.campusResidency
    && left.trafficProfile.length === right.trafficProfile.length
    && left.trafficProfile.every((value, index) => value === right.trafficProfile[index]);
}
