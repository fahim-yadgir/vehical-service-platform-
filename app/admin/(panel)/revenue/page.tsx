"use client";

import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import {
  Activity,
  Building2,
  Calendar,
  Clock,
  IndianRupee,
  PieChart,
  Receipt,
} from "lucide-react";
import Topbar from "../../../../components/navbar/Topbar";
import PlatformRevenueChart from "../../../../components/admin/PlatformRevenueChart";
import {
  formatDate,
  formatINR,
  presetRange,
  previousRange,
  ymd,
  type Preset,
} from "../../../../lib/revenue";

const API = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}`;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const PRESET_LABELS: Record<Preset, string> = {
  thisMonth: "This month",
  lastMonth: "Last month",
  last3Months: "Last 3 months",
  thisFY: "This financial year",
  lastFY: "Last financial year",
  custom: "Custom range",
};

const PLAN_PALETTE = [
  { stroke: "#f97316", dot: "bg-orange-500", soft: "bg-orange-50 text-orange-700" },
  { stroke: "#eab308", dot: "bg-amber-400", soft: "bg-amber-50 text-amber-800" },
  { stroke: "#0ea5e9", dot: "bg-sky-500", soft: "bg-sky-50 text-sky-700" },
  { stroke: "#10b981", dot: "bg-emerald-500", soft: "bg-emerald-50 text-emerald-700" },
];

const PERIOD_BAR_STYLES = [
  "from-indigo-500 via-indigo-400 to-sky-400",
  "from-violet-500 via-purple-400 to-fuchsia-400",
  "from-emerald-500 via-teal-400 to-cyan-400",
  "from-orange-500 via-amber-400 to-yellow-300",
];

type RevenueSummary = {
  total: number;
  count: number;
  average: number;
  payingTenants: number;
};

type RevenuePrevious = {
  total: number;
  count: number;
};

type RevenueMonthPoint = {
  month: string;
  total: number;
  count: number;
};

type BreakdownPoint = {
  label: string;
  amount: number;
  count?: number;
};

type RevenuePaymentItem = {
  id: string;
  invoiceNo: string;
  tenantId: string;
  tenant: string;
  plan: string;
  months?: number;
  days?: number;
  amount: number;
  payDate: string;
};

type RevenueApiResponse = {
  summary?: RevenueSummary;
  previous?: RevenuePrevious | null;
  byMonth?: RevenueMonthPoint[];
  byPlan?: Array<{
    plan?: string;
    planName?: string;
    label?: string;
    name?: string;
    total?: number;
    amount?: number;
    count?: number;
  }>;
  byPeriod?: Array<{
    period?: string;
    label?: string;
    name?: string;
    months?: number;
    days?: number;
    total?: number;
    amount?: number;
    count?: number;
  }>;
  payments?: RevenuePaymentItem[];
  error?: string;
};

type RevenueSwrKey = readonly [
  string,
  string,
  string,
  string,
  string,
  string,
];

function formatMonthLabel(ym: string): string {
  const parts = ym.split("-");
  if (parts.length !== 2) return ym;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(monthIdx) || monthIdx < 0 || monthIdx > 11) {
    return ym;
  }
  return new Date(Date.UTC(year, monthIdx, 1)).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function inferPeriodLabel(input: {
  label?: string;
  months?: number;
  days?: number;
  planText?: string;
}): string {
  if (input.label && input.label.trim()) return input.label.trim();

  if (typeof input.months === "number" && input.months > 0) {
    if (input.months === 12) return "1 Year";
    return input.months === 1 ? "1 Month" : `${input.months} Months`;
  }

  if (typeof input.days === "number" && input.days > 0) {
    if (input.days >= 360) return "1 Year";
    if (input.days >= 170) return "6 Months";
    if (input.days >= 80) return "3 Months";
    if (input.days >= 25) return "1 Month";
    return `${input.days} Days`;
  }

  const text = (input.planText ?? "").toLowerCase();
  if (text.includes("1 year") || text.includes("12 month") || text.includes("annual")) {
    return "1 Year";
  }
  if (text.includes("6 month")) return "6 Months";
  if (text.includes("3 month")) return "3 Months";
  if (text.includes("1 month") || text.includes("monthly")) return "1 Month";

  return input.planText?.trim() || "1 Month";
}

function CountUpNumber({
  value,
  prefix = "",
  duration = 750,
}: {
  value: number;
  prefix?: string;
  duration?: number;
}) {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    const target = Number.isFinite(value) ? value : 0;
    if (target === 0) {
      setDisplayValue(0);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(target * eased));

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplayValue(target);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, duration]);

  return (
    <span>
      {prefix}
      {displayValue.toLocaleString("en-IN")}
    </span>
  );
}

/* 1. DONUT CHART: Revenue by Plan (Silver, Golden, Diamond, etc.) */
function PlanDonutChartCard({
  items,
  emptyText,
}: {
  items: BreakdownPoint[];
  emptyText: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);

  const totalAmount = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [items]
  );

  useEffect(() => {
    if (items.length === 0 || totalAmount <= 0) {
      setProgress(0);
      return;
    }

    setProgress(0);
    let rafId = 0;
    const start = performance.now();
    const duration = 750;

    const animate = (now: number) => {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setProgress(eased);
      if (p < 1) {
        rafId = requestAnimationFrame(animate);
      }
    };

    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, [totalAmount, items.length]);

  const radius = 64;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;

  const activeItem =
    hoveredIdx !== null && items[hoveredIdx] ? items[hoveredIdx] : null;
  const activePct =
    activeItem && totalAmount > 0
      ? Math.round(((Number(activeItem.amount) || 0) / totalAmount) * 100)
      : null;

  let cumulativeFraction = 0;

  return (
    <section className="group rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-black text-slate-900">Revenue by plan</h3>
          <p className="mt-0.5 text-sm text-slate-500">
            Silver, Golden & plan share distribution
          </p>
        </div>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600 transition-transform duration-200 group-hover:scale-105">
          <PieChart size={19} />
        </div>
      </div>

      {items.length === 0 || totalAmount <= 0 ? (
        <p className="mt-5 rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
          {emptyText}
        </p>
      ) : (
        <div className="mt-6 flex flex-col items-center gap-6 sm:flex-row sm:items-center">
          {/* Donut SVG */}
          <div className="relative flex h-44 w-44 shrink-0 items-center justify-center">
            <svg viewBox="0 0 176 176" className="h-44 w-44 -rotate-90 overflow-visible">
              <circle
                cx="88"
                cy="88"
                r={radius}
                fill="none"
                stroke="#f1f5f9"
                strokeWidth={strokeWidth}
              />

              {items.map((item, idx) => {
                const amount = Number(item.amount) || 0;
                const fraction = totalAmount > 0 ? amount / totalAmount : 0;
                const animatedLength = fraction * circumference * progress;
                const dashOffset = -(cumulativeFraction * circumference);
                cumulativeFraction += fraction;

                const palette = PLAN_PALETTE[idx % PLAN_PALETTE.length];
                const isHovered = hoveredIdx === idx;

                return (
                  <circle
                    key={item.label}
                    cx="88"
                    cy="88"
                    r={radius}
                    fill="none"
                    stroke={palette.stroke}
                    strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${Math.max(0, animatedLength)} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="cursor-pointer transition-all duration-200"
                    style={{
                      opacity: hoveredIdx === null || isHovered ? 1 : 0.45,
                    }}
                  />
                );
              })}
            </svg>

            {/* Center Label */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {activeItem ? activeItem.label : "Total Plan"}
              </span>
              <span className="mt-0.5 text-base font-black text-slate-900">
                {formatINR(activeItem ? Number(activeItem.amount) || 0 : totalAmount)}
              </span>
              {activePct !== null && (
                <span className="mt-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                  {activePct}% share
                </span>
              )}
            </div>
          </div>

          {/* Interactive Legend */}
          <div className="w-full flex-1 space-y-2.5">
            {items.map((item, idx) => {
              const amount = Number(item.amount) || 0;
              const sharePct = totalAmount > 0 ? Math.round((amount / totalAmount) * 100) : 0;
              const palette = PLAN_PALETTE[idx % PLAN_PALETTE.length];
              const isHovered = hoveredIdx === idx;

              return (
                <div
                  key={item.label}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-all duration-150 ${
                    isHovered
                      ? "border-slate-300 bg-slate-50 shadow-xs translate-x-0.5"
                      : "border-slate-100 bg-white hover:bg-slate-50/70"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`h-3 w-3 shrink-0 rounded-full transition-transform duration-150 ${palette.dot} ${
                        isHovered ? "scale-125" : ""
                      }`}
                    />
                    <span className="truncate text-sm font-bold text-slate-800">
                      {item.label}
                    </span>
                    <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${palette.soft}`}>
                      {sharePct}%
                    </span>
                  </div>
                  <span className="shrink-0 text-sm font-black text-slate-900">
                    {formatINR(amount)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

/* 2. PERIOD COLUMN CHART: 1 Month, 3 Months, 6 Months, 1 Year */
function PeriodColumnChartCard({
  items,
  emptyText,
}: {
  items: BreakdownPoint[];
  emptyText: string;
}) {
  const [grow, setGrow] = useState(false);

  const totalAmount = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [items]
  );

  const maxAmount = useMemo(
    () => Math.max(1, ...items.map((item) => Number(item.amount) || 0)),
    [items]
  );

  useEffect(() => {
    setGrow(false);
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => setGrow(true));
    });
    return () => cancelAnimationFrame(id);
  }, [totalAmount, items.length]);

  return (
    <section className="group rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-black text-slate-900">Revenue by period</h3>
          <p className="mt-0.5 text-sm text-slate-500">
            1 Month, 3 Months, 6 Months & 1 Year comparison
          </p>
        </div>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition-transform duration-200 group-hover:scale-105">
          <Clock size={19} />
        </div>
      </div>

      {items.length === 0 || totalAmount <= 0 ? (
        <p className="mt-5 rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
          {emptyText}
        </p>
      ) : (
        <div className="mt-6">
          {/* Animated Vertical Columns */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 items-end pt-6">
            {items.map((item, idx) => {
              const amount = Number(item.amount) || 0;
              const heightPct = Math.max(10, Math.min(100, (amount / maxAmount) * 100));
              const sharePct = totalAmount > 0 ? Math.round((amount / totalAmount) * 100) : 0;
              const gradient = PERIOD_BAR_STYLES[idx % PERIOD_BAR_STYLES.length];

              return (
                <div
                  key={item.label}
                  className="group/col flex flex-col items-center rounded-xl p-2 transition-colors hover:bg-slate-50"
                >
                  <span className="mb-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 transition group-hover/col:bg-indigo-50 group-hover/col:text-indigo-700">
                    {sharePct}%
                  </span>

                  <span className="mb-2 text-xs font-black text-slate-900">
                    {formatINR(amount)}
                  </span>

                  <div className="flex h-36 w-full max-w-14 items-end justify-center rounded-xl bg-slate-100/80 p-1">
                    <div
                      className={`w-full rounded-lg bg-gradient-to-t ${gradient} shadow-xs transition-all duration-700 ease-out group-hover/col:brightness-105 group-hover/col:-translate-y-0.5`}
                      style={{
                        height: grow ? `${heightPct}%` : "0%",
                      }}
                    />
                  </div>

                  <span className="mt-2.5 text-center text-xs font-bold text-slate-700">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

async function fetchRevenue([
  ,
  baseUrl,
  from,
  to,
  prevFrom,
  prevTo,
]: RevenueSwrKey): Promise<RevenueApiResponse> {
  if (!ISO_DATE_RE.test(from) || !ISO_DATE_RE.test(to)) {
    throw new Error("Invalid date range.");
  }

  const params = new URLSearchParams({
    from,
    to,
    page: "1",
    limit: "50",
  });

  if (ISO_DATE_RE.test(prevFrom) && ISO_DATE_RE.test(prevTo)) {
    params.set("prevFrom", prevFrom);
    params.set("prevTo", prevTo);
  }

  const token =
    typeof window !== "undefined" ? localStorage.getItem("token") : null;

  const res = await fetch(`${baseUrl}/api/admin/revenue?${params.toString()}`, {
    method: "GET",
    cache: "no-store",
    credentials: "include",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  const raw: unknown = await res.json().catch(() => null);
  const json = (raw && typeof raw === "object" ? raw : null) as RevenueApiResponse | null;

  if (!res.ok || !json) {
    throw new Error(json?.error ?? "Unable to load revenue analytics.");
  }

  return json;
}

export default function Revenue() {
  const [today, setToday] = useState<string | null>(null);
  const [preset, setPreset] = useState<Preset>("thisMonth");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  useEffect(() => {
    setToday(ymd(new Date()));
  }, []);

  const changePreset = (next: Preset) => {
    if (next === "custom" && today && !customFrom && !customTo) {
      setCustomFrom(presetRange("thisMonth", today).from);
      setCustomTo(today);
    }
    setPreset(next);
  };

  const invalid =
    preset === "custom" &&
    (!customFrom || !customTo || customFrom > customTo);

  const range = useMemo(() => {
    if (!today || invalid) return null;
    return preset === "custom"
      ? { from: customFrom, to: customTo }
      : presetRange(preset, today);
  }, [today, invalid, preset, customFrom, customTo]);

  const prevRange = useMemo(() => {
    if (!range || !today) return null;
    return previousRange(range, today, preset);
  }, [range, today, preset]);

  const hasValidRange =
    Boolean(range) &&
    ISO_DATE_RE.test(range!.from) &&
    ISO_DATE_RE.test(range!.to);

  const hasValidPrevRange =
    Boolean(prevRange) &&
    ISO_DATE_RE.test(prevRange!.from) &&
    ISO_DATE_RE.test(prevRange!.to);

  const swrKey: RevenueSwrKey | null =
    hasValidRange && !invalid
      ? ([
          "admin-revenue-analytics",
          API,
          range!.from,
          range!.to,
          hasValidPrevRange ? prevRange!.from : "",
          hasValidPrevRange ? prevRange!.to : "",
        ] as const)
      : null;

  const { data, error, isLoading, mutate } = useSWR<RevenueApiResponse, Error>(
    swrKey,
    fetchRevenue,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      dedupingInterval: 1000,
    }
  );

  useEffect(() => {
    if (!swrKey) return;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void mutate();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [swrKey, mutate]);

  const summary = data?.summary ?? null;
  const prevTotal = data?.previous?.total ?? 0;
  const gross = summary?.total ?? 0;
  const growth = prevTotal > 0 ? ((gross - prevTotal) / prevTotal) * 100 : null;
  const payments = data?.payments ?? [];

  const chartData = useMemo(
    () =>
      (data?.byMonth ?? []).map((m) => ({
        label: formatMonthLabel(m.month),
        amount: Number(m.total) || 0,
      })),
    [data?.byMonth]
  );

  const byPlanItems: BreakdownPoint[] = useMemo(() => {
    if (Array.isArray(data?.byPlan) && data.byPlan.length > 0) {
      return data.byPlan
        .map((pl) => ({
          label: pl.label || pl.plan || pl.planName || pl.name || "Standard",
          amount: Number(pl.amount ?? pl.total ?? 0) || 0,
          count: pl.count,
        }))
        .sort((a, b) => b.amount - a.amount);
    }

    const map = new Map<string, number>();
    for (const p of payments) {
      const key = (p.plan || "Standard").trim() || "Standard";
      map.set(key, (map.get(key) ?? 0) + (Number(p.amount) || 0));
    }

    return Array.from(map.entries())
      .map(([label, amount]) => ({ label, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [data?.byPlan, payments]);

  const byPeriodItems: BreakdownPoint[] = useMemo(() => {
    if (Array.isArray(data?.byPeriod) && data.byPeriod.length > 0) {
      return data.byPeriod
        .map((item) => ({
          label: inferPeriodLabel({
            label: item.label || item.period || item.name,
            months: item.months,
            days: item.days,
          }),
          amount: Number(item.amount ?? item.total ?? 0) || 0,
          count: item.count,
        }))
        .sort((a, b) => b.amount - a.amount);
    }

    const map = new Map<string, number>();
    for (const p of payments) {
      const periodLabel = inferPeriodLabel({
        months: p.months,
        days: p.days,
        planText: p.plan,
      });
      map.set(periodLabel, (map.get(periodLabel) ?? 0) + (Number(p.amount) || 0));
    }

    return Array.from(map.entries())
      .map(([label, amount]) => ({ label, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [data?.byPeriod, payments]);

  const hasMonthRevenue = chartData.some((m) => m.amount > 0);

  const kpiCards = [
    {
      label: "Gross revenue",
      value: summary ? gross : 0,
      prefix: "₹",
      icon: IndianRupee,
      sub: summary
        ? growth === null
          ? "No earlier data to compare"
          : `${growth >= 0 ? "+" : ""}${growth.toFixed(1)}% vs previous period`
        : undefined,
      accent: "border-l-4 border-l-orange-500 hover:border-orange-300",
      iconStyle: "bg-orange-50 text-orange-600",
    },
    {
      label: "Invoices",
      value: summary ? summary.count : 0,
      prefix: "",
      icon: Receipt,
      sub: undefined,
      accent: "border-l-4 border-l-indigo-500 hover:border-indigo-300",
      iconStyle: "bg-indigo-50 text-indigo-600",
    },
    {
      label: "Average payment",
      value: summary ? summary.average : 0,
      prefix: "₹",
      icon: Activity,
      sub: undefined,
      accent: "border-l-4 border-l-emerald-500 hover:border-emerald-300",
      iconStyle: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Paying tenants",
      value: summary ? summary.payingTenants : 0,
      prefix: "",
      icon: Building2,
      sub: undefined,
      accent: "border-l-4 border-l-sky-500 hover:border-sky-300",
      iconStyle: "bg-sky-50 text-sky-600",
    },
  ];

  return (
    <>
      <Topbar
        title="Revenue Analytics"
        subtitle="Subscription payments received from service centres"
      />

      <div className="container space-y-6 pb-10">
        {/* Time Period */}
        <div className="card rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:border-slate-300">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Calendar size={18} className="text-slate-500" />
              <span className="text-sm font-semibold text-slate-700">
                Time Period:
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={preset}
                onChange={(e) => changePreset(e.target.value as Preset)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                {(Object.keys(PRESET_LABELS) as Preset[]).map((key) => (
                  <option key={key} value={key}>
                    {PRESET_LABELS[key]}
                  </option>
                ))}
              </select>

              {preset === "custom" && (
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                  <span className="text-sm text-slate-500">to</span>
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
              )}
            </div>
          </div>

          {invalid && (
            <p className="mt-3 text-sm font-medium text-rose-500">
              Invalid date range. Start date cannot be after the end date.
            </p>
          )}

          {error && !summary && (
            <p className="mt-3 text-sm font-medium text-rose-600">
              {error.message}
            </p>
          )}

          {range && !invalid && (
            <p className="mt-3 text-sm text-slate-500">
              Showing {formatDate(range.from)} – {formatDate(range.to)}
            </p>
          )}
        </div>

        {/* Animated KPI Cards (0 -> CountUp + Hover) */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className={`group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg ${card.accent}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-500 transition-colors group-hover:text-slate-700">
                      {card.label}
                    </p>
                    <p className="mt-2 text-3xl font-black tracking-tight text-slate-900">
                      {isLoading && !summary ? (
                        "–"
                      ) : summary ? (
                        <CountUpNumber value={card.value} prefix={card.prefix} />
                      ) : (
                        "–"
                      )}
                    </p>
                  </div>

                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${card.iconStyle}`}
                  >
                    <Icon size={20} />
                  </div>
                </div>

                {card.sub && (
                  <p className="mt-3 text-xs font-medium text-slate-500">
                    {card.sub}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Revenue by Month Chart */}
        <div className="card rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm transition hover:border-slate-300">
          <h2 className="text-xl font-black text-slate-900">Revenue by month</h2>
          <p className="muted mt-1 text-sm">
            Subscription revenue in the selected period
          </p>

          {summary && hasMonthRevenue ? (
            <div className="mt-4 transition-opacity duration-300">
              <PlatformRevenueChart data={chartData} />
            </div>
          ) : (
            <p className="py-16 text-center text-sm text-slate-500">
              {invalid
                ? "Choose a valid date range."
                : isLoading
                  ? "Loading monthly revenue…"
                  : "No payments in this period."}
            </p>
          )}
        </div>

        {/* Donut (By Plan) & Period Columns (1 Month / 3 Months / 6 Months / 1 Year) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <PlanDonutChartCard
            items={byPlanItems}
            emptyText={isLoading ? "Loading plan revenue…" : "No plan revenue in this period."}
          />

          <PeriodColumnChartCard
            items={byPeriodItems}
            emptyText={isLoading ? "Loading period breakdown…" : "No period revenue in this period."}
          />
        </div>
      </div>
    </>
  );
}