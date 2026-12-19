"use client";

import {
  Activity,
  ArrowUpRight,
  BadgeIndianRupee,
  BarChart3,
  Check,
  ChevronDown,
  Cloud,
  CloudCog,
  Copy,
  Database,
  Gauge,
  Globe2,
  HardDrive,
  Info,
  LoaderCircle,
  Menu,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, InputHTMLAttributes } from "react";
import type { Estimate, SavedScenario, WorkloadInput } from "@/lib/types";
import { buildScenarioComparison } from "@/lib/scenario-comparison";
import { snapshotWorkload, workloadsEqual } from "@/lib/workload";

const defaultInput: WorkloadInput = {
  expectedUsers: 1200,
  trafficProfile: [18, 14, 12, 10, 12, 20, 35, 55, 72, 86, 92, 96, 88, 82, 90, 104, 112, 98, 76, 62, 54, 42, 30, 22],
  storageGb: 250,
  monthlyTransferGb: 1800,
  operatingSystem: "linux",
  campusResidency: false,
};

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

type EstimateResponse = Estimate;

function IconTile({ children, tone = "green" }: { children: React.ReactNode; tone?: "green" | "blue" | "orange" }) {
  const styles = {
    green: "bg-[#E8F4ED] text-[#176B52]",
    blue: "bg-[#EAF1FC] text-[#5175BA]",
    orange: "bg-[#FFF2E4] text-[#CE7A22]",
  };
  return <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${styles[tone]}`}>{children}</div>;
}

function Panel({ children, className = "", id }: { children: React.ReactNode; className?: string; id?: string }) {
  return <section id={id} className={`rounded-2xl border border-line bg-white shadow-card ${className}`}>{children}</section>;
}

function SectionTitle({ title, subtitle, trailing }: { title: string; subtitle?: string; trailing?: React.ReactNode }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-4">
      <div>
        <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-ink">{title}</h2>
        {subtitle && <p className="mt-1 text-xs leading-5 text-muted">{subtitle}</p>}
      </div>
      {trailing}
    </div>
  );
}

type NumericInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> & {
  value: number;
  decimal?: boolean;
  onValueChange: (value: string) => void;
};

function NumericInput({ value, decimal = false, onValueChange, onBlur, ...props }: NumericInputProps) {
  const [displayValue, setDisplayValue] = useState(String(value));

  useEffect(() => {
    setDisplayValue(String(value));
  }, [value]);

  return (
    <input
      {...props}
      type="text"
      inputMode={decimal ? "decimal" : "numeric"}
      value={displayValue}
      onChange={(event) => {
        setDisplayValue(event.target.value);
        onValueChange(event.target.value);
      }}
      onBlur={(event) => {
        const numericValue = Number(event.currentTarget.value);
        if (Number.isFinite(numericValue)) {
          const normalized = String(numericValue);
          setDisplayValue(normalized);
          onValueChange(normalized);
        }
        onBlur?.(event);
      }}
    />
  );
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line bg-white px-3 py-2.5 shadow-lg">
      <p className="mb-1.5 text-xs font-semibold text-ink">{label}</p>
      {payload.map((item) => (
        <p key={item.name} className="text-xs leading-5 text-muted">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
          {item.name}: <span className="font-semibold text-ink">{item.value}</span>
        </p>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const [input, setInput] = useState<WorkloadInput>(defaultInput);
  const [estimate, setEstimate] = useState<EstimateResponse | null>(null);
  const [loadingEstimate, setLoadingEstimate] = useState(true);
  const [error, setError] = useState("");
  const [scenarios, setScenarios] = useState<SavedScenario[]>([]);
  const [storageMode, setStorageMode] = useState<"postgresql" | "local demo file" | null>(null);
  const [loadingScenarios, setLoadingScenarios] = useState(true);
  const [saving, setSaving] = useState(false);
  const [scenarioName, setScenarioName] = useState("Campus portal — baseline");
  const [saveMessage, setSaveMessage] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [selectedScenarioIds, setSelectedScenarioIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const savingRef = useRef(false);
  const estimateRequestId = useRef(0);

  const refreshScenarios = useCallback(async (): Promise<boolean> => {
    setLoadingScenarios(true);
    try {
      const response = await fetch("/api/scenarios", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load scenarios.");
      setScenarios(data.scenarios);
      setStorageMode(data.storage);
      return true;
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load saved scenarios.");
      return false;
    } finally {
      setLoadingScenarios(false);
    }
  }, []);

  const submitEstimate = useCallback(async (workload: WorkloadInput) => {
    const requestId = ++estimateRequestId.current;
    const workloadSnapshot = snapshotWorkload(workload);
    setLoadingEstimate(true);
    setError("");
    try {
      const response = await fetch("/api/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(workloadSnapshot),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not calculate estimate.");
      if (requestId === estimateRequestId.current) {
        setEstimate({ ...data, input: snapshotWorkload(data.input) });
      }
    } catch (requestError) {
      if (requestId === estimateRequestId.current) {
        setError(requestError instanceof Error ? requestError.message : "Could not calculate estimate.");
      }
    } finally {
      if (requestId === estimateRequestId.current) setLoadingEstimate(false);
    }
  }, []);

  useEffect(() => {
    void refreshScenarios();
    const scenarioId = new URLSearchParams(window.location.search).get("scenario");
    if (!scenarioId) {
      void submitEstimate(snapshotWorkload(defaultInput));
      return;
    }

    let active = true;
    setLoadingEstimate(true);
    fetch(`/api/scenarios/${encodeURIComponent(scenarioId)}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not open shared scenario.");
        const scenario = data.scenario as SavedScenario;
        if (!workloadsEqual(scenario.input, scenario.estimate.input)) {
          throw new Error("The shared scenario has inconsistent workload and estimate data.");
        }
        if (active) {
          setInput(snapshotWorkload(scenario.input));
          setEstimate({ ...scenario.estimate, input: snapshotWorkload(scenario.estimate.input) });
          setScenarioName(scenario.name);
        }
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : "Could not open shared scenario.");
      })
      .finally(() => {
        if (active) setLoadingEstimate(false);
      });
    return () => {
      active = false;
    };
  }, [refreshScenarios, submitEstimate]);

  const peak = useMemo(() => Math.max(...input.trafficProfile), [input.trafficProfile]);
  const hourlyRows = estimate?.autoscaling.hourly ?? [];
  const comparisonColumns = useMemo(
    () => buildScenarioComparison(scenarios, selectedScenarioIds),
    [scenarios, selectedScenarioIds],
  );
  const cheapest = estimate?.costs.reduce((best, item) => item.totalMonthly < best.totalMonthly ? item : best);
  const secondCheapest = estimate?.costs
    .filter((item) => item.id !== cheapest?.id)
    .reduce<Estimate["costs"][number] | undefined>((best, item) => !best || item.totalMonthly < best.totalMonthly ? item : best, undefined);
  const savings = cheapest && secondCheapest ? secondCheapest.totalMonthly - cheapest.totalMonthly : 0;
  const estimateIsCurrent = estimate !== null && workloadsEqual(input, estimate.input);
  const utilizationData = estimate?.autoscaling.hourly.map((hour) => ({
    hour: hour.hour.slice(0, 2),
    demand: hour.demandRps,
    capacity: hour.actualInstances * estimate.autoscaling.instanceCapacityRps,
  })) ?? [];
  const autoscaleCostData = estimate ? [
    { name: "Autoscaled", instanceHours: estimate.autoscaling.autoscaledInstanceHours },
    { name: "Fixed peak", instanceHours: estimate.autoscaling.fixedPeakInstanceHours },
  ] : [];

  async function handleCalculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submitEstimate(snapshotWorkload(input));
  }

  function updateNumber(key: "expectedUsers" | "storageGb" | "monthlyTransferGb", value: string) {
    const parsed = Number(value);
    setInput((current) => ({ ...current, [key]: Number.isFinite(parsed) ? Math.max(0, parsed) : 0 }));
  }

  function updateTraffic(index: number, value: string) {
    const parsed = Number(value);
    setInput((current) => {
      const trafficProfile = [...current.trafficProfile];
      trafficProfile[index] = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
      return { ...current, trafficProfile };
    });
  }

  async function handleSave() {
    if (!estimate || !estimateIsCurrent || savingRef.current) return;
    savingRef.current = true;
    const savedInput = snapshotWorkload(estimate.input);
    setSaving(true);
    setSaveMessage("");
    setError("");
    try {
      const response = await fetch("/api/scenarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: scenarioName, input: savedInput, estimate }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Scenario could not be saved.");
      const savedScenario = data.scenario as SavedScenario;
      const savedEstimate = {
        ...savedScenario.estimate,
        input: snapshotWorkload(savedScenario.estimate.input),
      };
      const persistedScenario = {
        ...savedScenario,
        input: snapshotWorkload(savedScenario.input),
        estimate: savedEstimate,
      };
      setStorageMode(data.storage);
      setInput(persistedScenario.input);
      setEstimate(persistedScenario.estimate);
      setScenarioName(persistedScenario.name);
      setScenarios((current) => [
        persistedScenario,
        ...current.filter((scenario) => scenario.id !== persistedScenario.id),
      ].slice(0, 100));
      setSaveMessage("Scenario saved.");
      const refreshed = await refreshScenarios();
      if (!refreshed) {
        setSaveMessage("Scenario saved; showing the saved response, but the list could not be refreshed.");
      }
      const url = new URL(window.location.href);
      url.searchParams.set("scenario", persistedScenario.id);
      window.history.replaceState({}, "", url);
      setShareUrl(url.toString());
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Scenario could not be saved.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function copyShareUrl() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setSaveMessage("Share link copied.");
    } catch {
      setSaveMessage("Link ready — copy it from the address bar.");
    }
  }

  async function openScenario(scenario: SavedScenario) {
    setInput(snapshotWorkload(scenario.input));
    setEstimate({ ...scenario.estimate, input: snapshotWorkload(scenario.estimate.input) });
    setScenarioName(scenario.name);
    setError("");
    const url = new URL(window.location.href);
    url.searchParams.set("scenario", scenario.id);
    window.history.replaceState({}, "", url);
  }

  function toggleScenario(id: string) {
    setSelectedScenarioIds((current) => current.includes(id)
      ? current.filter((selectedId) => selectedId !== id)
      : current.length < 2 ? [...current, id] : [current[1], id]);
  }

  return (
    <div className="min-h-screen bg-canvas">
      <aside className={`fixed inset-y-0 left-0 z-30 flex w-[248px] flex-col border-r border-line bg-white transition-transform lg:translate-x-0 ${mobileMenuOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex h-[76px] items-center gap-3 border-b border-line px-6">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-forest text-white"><Cloud size={20} /></div>
          <div>
            <p className="text-[15px] font-bold tracking-[-0.04em] text-ink">CloudWise</p>
            <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-muted">Cost intelligence</p>
          </div>
          <button aria-label="Close menu" onClick={() => setMobileMenuOpen(false)} className="ml-auto rounded-lg p-1 text-muted lg:hidden"><X size={18} /></button>
        </div>
        <div className="px-4 pt-7">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#A0AAA3]">Workspace</p>
          <a href="#overview" onClick={() => setMobileMenuOpen(false)} className="mt-3 flex items-center gap-3 rounded-xl bg-[#EAF4EE] px-3 py-2.5 text-[13px] font-semibold text-forest">
            <BarChart3 size={17} /> Overview
          </a>
          <a href="#workload" onClick={() => setMobileMenuOpen(false)} className="mt-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[#68756D] hover:bg-canvas">
            <Activity size={17} /> Workload planner
          </a>
          <a href="#scenarios" onClick={() => setMobileMenuOpen(false)} className="mt-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[#68756D] hover:bg-canvas">
            <Database size={17} /> Scenarios
            {scenarios.length > 0 && <span className="ml-auto rounded-md bg-[#F0F3F0] px-1.5 py-0.5 text-[10px] text-muted">{scenarios.length}</span>}
          </a>
        </div>
        <div className="mx-4 mt-auto mb-5 rounded-2xl bg-[#F7F9F7] p-4">
          <div className="flex items-center gap-2 text-[12px] font-semibold text-ink"><ShieldCheck size={16} className="text-forest" /> Estimation only</div>
          <p className="mt-2 text-[11px] leading-[1.65] text-muted">Fictional rate card for planning and hackathon evaluation. Not a cloud provider quote.</p>
          <a href="#methodology" className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-forest hover:underline">View methodology <ArrowUpRight size={12} /></a>
        </div>
      </aside>
      {mobileMenuOpen && <button aria-label="Close navigation" onClick={() => setMobileMenuOpen(false)} className="fixed inset-0 z-20 bg-black/20 lg:hidden" />}

      <main className="min-h-screen lg:ml-[248px]">
        <header className="sticky top-0 z-10 flex h-[76px] items-center justify-between border-b border-line bg-white/95 px-5 backdrop-blur md:px-8">
          <div className="flex items-center gap-3">
            <button aria-label="Open menu" onClick={() => setMobileMenuOpen(true)} className="rounded-lg p-2 text-muted hover:bg-canvas lg:hidden"><Menu size={19} /></button>
            <div>
              <p className="text-[11px] font-medium text-muted">Workspace / <span className="text-ink">Overview</span></p>
              <h1 className="mt-0.5 text-[17px] font-semibold tracking-[-0.03em] text-ink">Cloud cost advisor</h1>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-line bg-white px-3 py-2 text-[11px] font-medium text-[#66736B]">
            <span className="h-2 w-2 rounded-full bg-[#39A876]" />
            {storageMode === "postgresql" ? "PostgreSQL connected" : storageMode === "local demo file" ? "Local demo storage" : "Checking storage"}
          </div>
        </header>

        <div className="mx-auto max-w-[1440px] px-5 py-7 md:px-8 md:py-9">
          <div id="overview" className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.13em] text-forest"><span className="h-1.5 w-1.5 rounded-full bg-forest" /> Workload analysis</p>
              <h2 className="text-[27px] font-semibold tracking-[-0.045em] text-ink md:text-[32px]">Plan your cloud with confidence.</h2>
              <p className="mt-2 max-w-2xl text-[13px] leading-6 text-muted">Compare service models, projected monthly spend, and scale behavior against your workload profile.</p>
            </div>
            <button type="button" onClick={() => void submitEstimate(input)} disabled={loadingEstimate} className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-4 text-[12px] font-semibold text-ink transition hover:border-[#B5C9BC] disabled:opacity-60">
              {loadingEstimate ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCw size={14} />} Recalculate
            </button>
          </div>

          {error && <div role="alert" className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] text-red-800"><Info size={16} className="mt-0.5 shrink-0" />{error}<button onClick={() => setError("")} className="ml-auto"><X size={15} /></button></div>}
          {estimate && !estimateIsCurrent && <div role="status" className="mb-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-[#81551F]"><Info size={16} className="mt-0.5 shrink-0" />Workload inputs changed since this estimate was calculated. Recalculate before saving this scenario.</div>}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Panel className="flex items-center gap-4 p-5">
              <IconTile><BadgeIndianRupee size={19} /></IconTile>
              <div className="min-w-0"><p className="text-[11px] font-medium text-muted">Lowest estimated / month</p><p className="mt-1 text-[21px] font-semibold tracking-[-0.04em] text-ink">{loadingEstimate ? "—" : currency.format(cheapest?.totalMonthly ?? 0)}</p><p className="mt-1 text-[10px] text-muted">{cheapest?.name ?? "Calculating"}{savings > 0 && <span className="text-forest"> · saves {currency.format(savings)} vs next best</span>}</p></div>
            </Panel>
            <Panel className="flex items-center gap-4 p-5">
              <IconTile tone="blue"><Gauge size={19} /></IconTile>
              <div className="min-w-0"><p className="text-[11px] font-medium text-muted">Peak hourly demand</p><p className="mt-1 text-[21px] font-semibold tracking-[-0.04em] text-ink">{number.format(estimate?.peakRequestsPerSecond ?? peak)} <span className="text-[12px] font-medium text-muted">RPS</span></p><p className="mt-1 text-[10px] text-muted">{number.format(input.expectedUsers)} expected users</p></div>
            </Panel>
            <Panel className="flex items-center gap-4 p-5">
              <IconTile tone="orange"><CloudCog size={19} /></IconTile>
              <div className="min-w-0"><p className="text-[11px] font-medium text-muted">Recommended service</p><p className="mt-1 text-[21px] font-semibold tracking-[-0.04em] text-ink">{estimate?.recommendation.serviceModel ?? "—"}</p><p className="mt-1 text-[10px] text-muted">{estimate?.recommendation.deploymentModel ?? "Calculating"}</p></div>
            </Panel>
            <Panel className="flex items-center gap-4 p-5">
              <IconTile><Activity size={19} /></IconTile>
              <div className="min-w-0"><p className="text-[11px] font-medium text-muted">Autoscaling SLA breaches</p><p className="mt-1 text-[21px] font-semibold tracking-[-0.04em] text-ink">{estimate?.autoscaling.slaBreachHours ?? "—"} <span className="text-[12px] font-medium text-muted">hours</span></p><p className="mt-1 text-[10px] text-muted">With one-hour scale-up delay</p></div>
            </Panel>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.52fr)_minmax(330px,0.88fr)]">
            <div className="space-y-5">
              <Panel className="p-5 md:p-6">
                <SectionTitle title="Monthly cost comparison" subtitle="All options use the same storage and outbound transfer assumptions." trailing={<span className="rounded-lg bg-[#E8F4ED] px-2.5 py-1.5 text-[10px] font-semibold text-forest">INR / month</span>} />
                {loadingEstimate ? <div className="h-[245px] animate-pulse rounded-xl bg-canvas" /> : (
                  <div className="h-[245px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={estimate?.costs.map((option) => ({ name: option.name.replace(" ", "\n"), cost: option.totalMonthly })) ?? []} margin={{ top: 8, right: 8, left: 3, bottom: 8 }}>
                        <CartesianGrid vertical={false} stroke="#EDF0ED" />
                        <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#78847D" }} axisLine={false} tickLine={false} interval={0} />
                        <YAxis tick={{ fontSize: 10, fill: "#78847D" }} axisLine={false} tickLine={false} tickFormatter={(value: number) => value >= 100000 ? `₹${(value / 100000).toFixed(1)}L` : `₹${Math.round(value / 1000)}k`} width={48} />
                        <Tooltip content={<ChartTooltip />} cursor={{ fill: "#F7F9F7" }} />
                        <Bar dataKey="cost" name="Monthly cost" fill="#28785D" radius={[6, 6, 0, 0]} maxBarSize={40} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {estimate?.costs.map((option) => (
                    <div key={option.id} className={`rounded-xl border p-3 ${option.id === cheapest?.id ? "border-[#B8D7C5] bg-[#F4FAF6]" : "border-[#EEF1EE] bg-[#FBFCFB]"}`}>
                      <div className="flex items-center gap-1.5">
                        <span className={`h-1.5 w-1.5 rounded-full ${option.id === cheapest?.id ? "bg-forest" : "bg-[#AAB6AD]"}`} />
                        <p className="truncate text-[9px] font-medium text-muted">{option.name}</p>
                      </div>
                      <p className="mt-2 text-[13px] font-semibold text-ink">{currency.format(option.totalMonthly)}</p>
                    </div>
                  ))}
                </div>
              </Panel>

              <Panel className="p-5 md:p-6">
                <SectionTitle title="24-hour autoscaling simulation" subtitle="PaaS capacity versus hourly demand; target utilization is 70%." trailing={<span className="inline-flex items-center gap-1.5 text-[10px] text-muted"><span className="h-2 w-2 rounded-full bg-[#4B9D78]" /> Demand <span className="ml-2 h-0.5 w-3 bg-[#6C83CE]" /> Capacity</span>} />
                <div className="h-[235px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={utilizationData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#EDF0ED" />
                      <XAxis dataKey="hour" tick={{ fontSize: 9, fill: "#8B968E" }} axisLine={false} tickLine={false} interval={2} tickFormatter={(value) => `${value}h`} />
                      <YAxis tick={{ fontSize: 9, fill: "#8B968E" }} axisLine={false} tickLine={false} width={34} />
                      <Tooltip content={<ChartTooltip />} />
                      <Line type="monotone" dataKey="demand" name="Demand (RPS)" stroke="#4B9D78" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                      <Line type="stepAfter" dataKey="capacity" name="Actual capacity (RPS)" stroke="#6C83CE" strokeWidth={2} strokeDasharray="5 4" dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 max-h-[220px] overflow-auto rounded-xl border border-[#EEF1EE]">
                  <table className="w-full min-w-[460px] border-collapse text-left">
                    <thead className="sticky top-0 bg-[#F8FAF8]">
                      <tr className="text-[9px] uppercase tracking-[0.07em] text-muted">
                        <th className="px-3 py-2 font-semibold">Hour</th>
                        <th className="px-3 py-2 text-right font-semibold">Demand (RPS)</th>
                        <th className="px-3 py-2 text-right font-semibold">Required</th>
                        <th className="px-3 py-2 text-right font-semibold">Actual</th>
                        <th className="px-3 py-2 text-right font-semibold">Utilization</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hourlyRows.map((hour) => (
                        <tr key={hour.hour} className="border-t border-[#F0F2F0]">
                          <td className="px-3 py-2 text-[10px] font-medium text-ink">{hour.hour}</td>
                          <td className="px-3 py-2 text-right text-[10px] text-[#65736A]">{number.format(hour.demandRps)}</td>
                          <td className="px-3 py-2 text-right text-[10px] text-[#65736A]">{hour.requiredInstances}</td>
                          <td className="px-3 py-2 text-right text-[10px] text-[#65736A]">{hour.actualInstances}</td>
                          <td className={`px-3 py-2 text-right text-[10px] font-medium ${hour.utilizationPercent > 100 ? "text-red-600" : "text-[#65736A]"}`}>{hour.utilizationPercent}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                  <div className="rounded-xl bg-[#F7F9F7] px-3 py-3"><p className="text-[10px] text-muted">Scale target</p><p className="mt-1 text-[14px] font-semibold text-ink">{estimate?.autoscaling.targetUtilizationPercent}%</p></div>
                  <div className="rounded-xl bg-[#F7F9F7] px-3 py-3"><p className="text-[10px] text-muted">Instances at peak</p><p className="mt-1 text-[14px] font-semibold text-ink">{estimate?.autoscaling.fixedPeakInstances}</p></div>
                  <div className="rounded-xl bg-[#F7F9F7] px-3 py-3"><p className="text-[10px] text-muted">Unused capacity</p><p className="mt-1 text-[14px] font-semibold text-ink">{number.format(estimate?.autoscaling.overProvisionedInstanceHours ?? 0)} <span className="text-[10px] font-normal text-muted">instance-hours</span></p></div>
                  <div className="rounded-xl bg-[#F7F9F7] px-3 py-3"><p className="text-[10px] text-muted">Saved vs fixed peak</p><p className="mt-1 text-[14px] font-semibold text-forest">{number.format(estimate?.autoscaling.instanceHoursSaved ?? 0)} <span className="text-[10px] font-normal text-muted">instance-hours</span></p></div>
                </div>
                <div className="mt-5 border-t border-line pt-4">
                  <div className="mb-2 flex items-center justify-between"><p className="text-[11px] font-semibold text-ink">Autoscaled vs fixed peak</p><span className="text-[10px] text-muted">PaaS instance-hours / day</span></div>
                  <div className="h-[94px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={autoscaleCostData} layout="vertical" margin={{ left: 4, right: 24, top: 4, bottom: 4 }}>
                        <XAxis type="number" hide />
                        <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 10, fill: "#78847D" }} axisLine={false} tickLine={false} />
                        <Tooltip content={<ChartTooltip />} cursor={{ fill: "#F7F9F7" }} />
                        <Bar dataKey="instanceHours" name="Instance-hours" fill="#82B99A" radius={[0, 5, 5, 0]} barSize={20} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </Panel>

              <Panel className="p-5 md:p-6">
                <SectionTitle title="Recommendation" subtitle="A transparent match between the workload constraints and service model." />
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-[#E8F0E9] bg-[#FAFCFA] p-4">
                    <div className="flex items-center gap-2"><IconTile><CloudCog size={17} /></IconTile><div><p className="text-[10px] text-muted">Service model</p><p className="text-[14px] font-semibold text-ink">{estimate?.recommendation.serviceModel}</p></div></div>
                    <p className="mt-3 text-[11px] leading-[1.7] text-[#65736A]">{estimate?.recommendation.serviceModelReason}</p>
                  </div>
                  <div className="rounded-xl border border-[#E8F0E9] bg-[#FAFCFA] p-4">
                    <div className="flex items-center gap-2"><IconTile tone="blue"><Globe2 size={17} /></IconTile><div><p className="text-[10px] text-muted">Deployment model</p><p className="text-[14px] font-semibold text-ink">{estimate?.recommendation.deploymentModel}</p></div></div>
                    <p className="mt-3 text-[11px] leading-[1.7] text-[#65736A]">{estimate?.recommendation.deploymentModelReason}</p>
                  </div>
                </div>
                <ul className="mt-4 space-y-2">
                  {estimate?.recommendation.additionalReasons.map((reason) => <li key={reason} className="flex gap-2 text-[11px] leading-5 text-muted"><Check size={14} className="mt-0.5 shrink-0 text-forest" />{reason}</li>)}
                </ul>
              </Panel>

              <Panel id="methodology" className="p-5 md:p-6">
                <SectionTitle title="How estimates are calculated" subtitle="The assumptions are intentionally visible; results are planning estimates, not cloud quotes." />
                <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
                  {estimate?.methodology.map((item, index) => <div key={item} className="flex gap-2.5 text-[11px] leading-[1.65] text-[#68756D]"><span className="mt-0.5 grid h-[17px] w-[17px] shrink-0 place-items-center rounded-full bg-[#E8F4ED] text-[9px] font-bold text-forest">{index + 1}</span>{item}</div>)}
                </div>
              </Panel>
            </div>

            <div className="space-y-5">
              <Panel id="workload" className="p-5 md:p-6">
                <SectionTitle title="Workload profile" subtitle="Adjust the values to model your application." trailing={<span className="rounded-lg bg-[#F2F5F2] px-2 py-1 text-[9px] font-semibold uppercase tracking-wide text-muted">Input</span>} />
                <form onSubmit={handleCalculate} className="space-y-4">
                  <label className="block">
                    <span className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold text-[#46544B]"><Users size={14} className="text-muted" /> Expected users</span>
                    <NumericInput min="1" max="10000000" required value={input.expectedUsers} onValueChange={(value) => updateNumber("expectedUsers", value)} className="h-10 w-full rounded-lg border border-line bg-white px-3 text-[12px] text-ink" />
                  </label>
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="flex items-center gap-2 text-[11px] font-semibold text-[#46544B]"><Activity size={14} className="text-muted" /> 24-hour traffic profile</span>
                      <span className="text-[9px] text-muted">sustained RPS / hour</span>
                    </div>
                    <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8 xl:grid-cols-6 2xl:grid-cols-8">
                      {input.trafficProfile.map((value, index) => (
                        <label key={index} className="min-w-0">
                          <span className="mb-1 block text-center text-[8px] text-muted">{String(index).padStart(2, "0")}h</span>
                          <NumericInput aria-label={`Traffic at hour ${index}`} className="hourly-input h-8 w-full rounded-md border border-line bg-white px-1 text-center text-[10px] text-ink" min="0" max="100000" value={value} onValueChange={(nextValue) => updateTraffic(index, nextValue)} />
                        </label>
                      ))}
                    </div>
                    <p className="mt-2 flex justify-between text-[9px] text-muted"><span>Peak: {number.format(peak)} RPS</span><span>24 hourly samples</span></p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#46544B]"><HardDrive size={13} className="text-muted" /> Storage (GB)</span>
                      <NumericInput decimal min="0" max="10000000" value={input.storageGb} onValueChange={(value) => updateNumber("storageGb", value)} className="h-10 w-full rounded-lg border border-line bg-white px-3 text-[12px] text-ink" />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#46544B]"><ArrowUpRight size={13} className="text-muted" /> Transfer out (GB)</span>
                      <NumericInput decimal min="0" max="10000000" value={input.monthlyTransferGb} onValueChange={(value) => updateNumber("monthlyTransferGb", value)} className="h-10 w-full rounded-lg border border-line bg-white px-3 text-[12px] text-ink" />
                    </label>
                  </div>
                  <label className="block">
                    <span className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold text-[#46544B]"><Server size={13} className="text-muted" /> Operating system requirement</span>
                    <span className="relative block">
                      <select value={input.operatingSystem} onChange={(event) => setInput((current) => ({ ...current, operatingSystem: event.target.value as WorkloadInput["operatingSystem"] }))} className="h-10 w-full appearance-none rounded-lg border border-line bg-white px-3 pr-9 text-[12px] text-ink">
                        <option value="linux">Linux — standard managed runtime is acceptable</option>
                        <option value="windows">Windows — requires OS-level control</option>
                        <option value="custom">Custom OS — requires dedicated image/control</option>
                      </select>
                      <ChevronDown size={14} className="pointer-events-none absolute right-3 top-3 text-muted" />
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line px-3 py-3">
                    <input type="checkbox" checked={input.campusResidency} onChange={(event) => setInput((current) => ({ ...current, campusResidency: event.target.checked }))} className="mt-0.5 accent-[#176B52]" />
                    <span><span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#46544B]"><ShieldCheck size={13} className="text-muted" /> Campus data residency required</span><span className="mt-1 block text-[9px] leading-4 text-muted">Recommend keeping sensitive data on campus or in an approved local region.</span></span>
                  </label>
                  <button type="submit" disabled={loadingEstimate} className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-forest text-[12px] font-semibold text-white transition hover:bg-[#125B45] disabled:cursor-not-allowed disabled:opacity-60">
                    {loadingEstimate ? <LoaderCircle size={15} className="animate-spin" /> : <BarChart3 size={15} />} {loadingEstimate ? "Calculating..." : "Calculate my estimate"}
                  </button>
                </form>
              </Panel>

              <Panel className="p-5 md:p-6">
                <SectionTitle title="Monthly cost breakdown" subtitle="Compute, storage, and data transfer by option." />
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[380px] border-collapse text-left">
                    <thead><tr className="border-b border-line text-[9px] uppercase tracking-[0.08em] text-muted"><th className="pb-2 font-semibold">Option</th><th className="pb-2 text-right font-semibold">Compute</th><th className="pb-2 text-right font-semibold">Storage + transfer</th><th className="pb-2 text-right font-semibold">Total</th></tr></thead>
                    <tbody>
                      {estimate?.costs.map((option) => (
                        <tr key={option.id} className="border-b border-[#F0F2F0] last:border-0">
                          <td className="py-3 pr-2 text-[10px] font-medium text-ink">{option.name}{option.id === cheapest?.id && <span className="ml-1 rounded bg-[#E8F4ED] px-1 py-0.5 text-[8px] text-forest">LOWEST</span>}</td>
                          <td className="py-3 text-right text-[10px] text-[#65736A]">{currency.format(option.computeMonthly)}</td>
                          <td className="py-3 text-right text-[10px] text-[#65736A]">{currency.format(option.storageMonthly + option.transferMonthly)}</td>
                          <td className="py-3 text-right text-[10px] font-semibold text-ink">{currency.format(option.totalMonthly)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 space-y-2">
                  {estimate?.costs.map((option) => <details key={option.id} className="group rounded-lg bg-[#F8FAF8] px-3 py-2">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-[10px] font-medium text-[#647168]">{option.name}<ChevronDown size={13} className="transition group-open:rotate-180" /></summary>
                    <ul className="mt-2 space-y-1.5 border-t border-[#E9EEEA] pt-2">{option.assumptions.map((assumption) => <li key={assumption} className="text-[9px] leading-4 text-muted">• {assumption}</li>)}</ul>
                  </details>)}
                </div>
              </Panel>

              <Panel id="scenarios" className="p-5 md:p-6">
                <SectionTitle title="Scenario manager" subtitle="Save and share estimates, then compare any two." trailing={<span className="grid h-8 w-8 place-items-center rounded-lg bg-[#F4F7F4] text-muted"><Database size={15} /></span>} />
                <div className="rounded-xl border border-[#E8F0E9] bg-[#FAFCFA] p-3.5">
                  <label className="block text-[10px] font-semibold text-[#536158]">
                    Scenario name
                    <input value={scenarioName} maxLength={80} onChange={(event) => setScenarioName(event.target.value)} className="mt-1.5 h-9 w-full rounded-lg border border-line bg-white px-2.5 text-[11px] font-normal text-ink" />
                  </label>
                  <button onClick={() => void handleSave()} disabled={saving || loadingEstimate || !estimateIsCurrent || !scenarioName.trim()} className="mt-2.5 flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-forest text-[11px] font-semibold text-white hover:bg-[#125B45] disabled:opacity-50">
                    {saving ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />} {saving ? "Saving..." : "Save current scenario"}
                  </button>
                  {saveMessage && <p className="mt-2 text-center text-[10px] font-medium text-forest">{saveMessage}</p>}
                  {shareUrl && <button onClick={() => void copyShareUrl()} className="mt-2 inline-flex w-full items-center justify-center gap-1.5 text-[10px] font-medium text-forest hover:underline"><Copy size={12} /> Copy shareable scenario URL</button>}
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-ink">Saved scenarios</p>
                  <button onClick={() => void refreshScenarios()} aria-label="Refresh scenarios" className="rounded-md p-1 text-muted hover:bg-canvas"><RefreshCw size={13} /></button>
                </div>
                <p className="mt-1 text-[9px] leading-4 text-muted">{storageMode === "local demo file" ? "Local demo persistence: saved to this server’s .data folder; not shared across deployments." : storageMode === "postgresql" ? "PostgreSQL persistence: scenarios are shared through your database." : "Checking scenario storage..."}</p>
                {loadingScenarios ? <div className="mt-3 h-14 animate-pulse rounded-lg bg-canvas" /> : scenarios.length === 0 ? (
                  <div className="mt-3 rounded-xl border border-dashed border-[#DDE4DE] px-3 py-5 text-center">
                    <Database size={18} className="mx-auto text-[#A0AAA3]" />
                    <p className="mt-2 text-[10px] font-medium text-ink">No saved scenarios yet</p>
                    <p className="mt-1 text-[9px] text-muted">Save your first estimate to create a shareable link.</p>
                  </div>
                ) : (
                  <div className="mt-2 space-y-2">
                    {scenarios.map((scenario) => (
                      <div key={scenario.id} className="flex items-center gap-2 rounded-xl border border-[#EFF2EF] px-3 py-2.5">
                        <input type="checkbox" aria-label={`Select ${scenario.name} for comparison`} checked={selectedScenarioIds.includes(scenario.id)} onChange={() => toggleScenario(scenario.id)} className="accent-[#176B52]" />
                        <button onClick={() => void openScenario(scenario)} className="min-w-0 flex-1 text-left">
                          <p className="truncate text-[10px] font-semibold text-ink">{scenario.name}</p>
                          <p className="mt-1 text-[9px] text-muted">{new Date(scenario.createdAt).toLocaleDateString()} · {currency.format(scenario.estimate.costs.reduce((min, item) => Math.min(min, item.totalMonthly), Infinity))}/mo · peak {number.format(scenario.estimate.peakRequestsPerSecond)} RPS</p>
                        </button>
                        <button aria-label={`Share ${scenario.name}`} onClick={() => {
                          const url = new URL(window.location.href);
                          url.searchParams.set("scenario", scenario.id);
                          setShareUrl(url.toString());
                          setSaveMessage("Share link ready.");
                        }} className="rounded-md p-1.5 text-muted hover:bg-canvas hover:text-forest"><Copy size={13} /></button>
                      </div>
                    ))}
                  </div>
                )}
                {selectedScenarioIds.length > 0 && (
                  <button onClick={() => setCompareOpen(true)} disabled={selectedScenarioIds.length !== 2} className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[#C7D9CC] bg-white text-[10px] font-semibold text-forest hover:bg-[#F4FAF6] disabled:cursor-not-allowed disabled:opacity-50">
                    <BarChart3 size={13} /> {selectedScenarioIds.length === 2 ? "Compare selected scenarios" : "Select one more scenario to compare"}
                  </button>
                )}
              </Panel>

              <Panel className="p-5">
                <div className="flex items-start gap-3">
                  <IconTile tone="orange"><Info size={17} /></IconTile>
                  <div><p className="text-[11px] font-semibold text-ink">Illustrative rate card</p><p className="mt-1 text-[10px] leading-[1.65] text-muted">All rates are fictional and supplied for the CloudWise hackathon. Forecasts are not vendor quotes and do not include taxes or provider-specific features.</p></div>
                </div>
              </Panel>
            </div>
          </div>

          <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-line py-5 text-[10px] text-muted">
            <p>CloudWise · Cloud cost &amp; service-model advisor</p>
            <p className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-[#46A577]" /> Estimate engine operational</p>
          </footer>
        </div>
      </main>

      {compareOpen && comparisonColumns.length === 2 && (
        <div role="dialog" aria-modal="true" aria-labelledby="compare-title" className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#172A24]/40 p-4">
          <div className="my-auto w-full max-w-[760px] rounded-2xl bg-white p-5 shadow-2xl md:p-7">
            <div className="flex items-start justify-between gap-4">
              <div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-forest">Scenario analysis</p><h2 id="compare-title" className="mt-1 text-[20px] font-semibold tracking-[-0.03em] text-ink">Compare saved workloads</h2><p className="mt-1 text-[11px] text-muted">Side-by-side cost, demand, and recommendation comparison.</p></div>
              <button onClick={() => setCompareOpen(false)} aria-label="Close comparison" className="rounded-lg p-2 text-muted hover:bg-canvas"><X size={18} /></button>
            </div>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[580px] border-collapse text-left">
                <thead><tr className="border-b border-line"><th className="pb-3 text-[10px] font-semibold uppercase tracking-wide text-muted">Metric</th>{comparisonColumns.map((scenario) => <th key={scenario.id} className="pb-3 px-3 text-[12px] font-semibold text-ink"><span className="block">{scenario.name}</span><span className="mt-1 block text-[9px] font-normal text-muted">{number.format(scenario.peakRps)} RPS · #{scenario.id.slice(0, 8)}</span></th>)}</tr></thead>
                <tbody>
                  {[
                    ["Lowest monthly estimate", (scenario: typeof comparisonColumns[number]) => currency.format(scenario.lowestMonthlyCost)],
                    ["Peak demand", (scenario: typeof comparisonColumns[number]) => `${number.format(scenario.peakRps)} RPS`],
                    ["Expected users", (scenario: typeof comparisonColumns[number]) => number.format(scenario.expectedUsers)],
                    ["Recommended service", (scenario: typeof comparisonColumns[number]) => scenario.serviceModel],
                    ["Deployment model", (scenario: typeof comparisonColumns[number]) => scenario.deploymentModel],
                    ["SLA breach hours", (scenario: typeof comparisonColumns[number]) => `${scenario.slaBreachHours} hrs`],
                    ["Autoscaled instance-hours", (scenario: typeof comparisonColumns[number]) => number.format(scenario.autoscaledInstanceHours)],
                  ].map(([label, getter]) => (
                    <tr key={label as string} className="border-b border-[#F0F2F0] last:border-0">
                      <td className="py-3 text-[10px] font-medium text-[#68756D]">{label as string}</td>
                      {comparisonColumns.map((scenario) => <td key={scenario.id} className="px-3 py-3 text-[11px] font-semibold text-ink">{(getter as (scenario: typeof comparisonColumns[number]) => string)(scenario)}</td>)}
                    </tr>
                  ))}
                  {comparisonColumns[0].costs.map((option) => (
                    <tr key={option.id} className="border-b border-[#F0F2F0] last:border-0">
                      <td className="py-3 text-[10px] font-medium text-[#68756D]">{option.name}</td>
                      {comparisonColumns.map((scenario) => {
                        const savedCost = scenario.costs.find((cost) => cost.id === option.id);
                        return <td key={scenario.id} className="px-3 py-3 text-[11px] text-ink">{currency.format(savedCost?.totalMonthly ?? 0)}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-5 flex justify-end"><button onClick={() => setCompareOpen(false)} className="rounded-lg bg-forest px-4 py-2 text-[11px] font-semibold text-white hover:bg-[#125B45]">Done</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
