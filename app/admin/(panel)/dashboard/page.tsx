"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Building2,
  Clock,
  IndianRupee,
  Users,
} from "lucide-react";
import Topbar from "../../../../components/navbar/Topbar";
import Badge from "../../../../components/ui/Badge";

type DashboardStats = {
  totalTenants: number;
  activeTenants: number;
  suspendedTenants: number;
  expiringIn30Days: number;
  platformUsers: number;
  revenueThisMonth: number;
};

type AttentionItem = {
  id: string;
  tenantName: string;
  planName: string;
  expiresInLabel: string;
};

type RecentTenantItem = {
  id: string;
  name: string;
  ownerName: string;
  joinedLabel: string;
  status: string;
};

type RawDashboardResponse = {
  kpis?: {
    totalTenants?: number;
    activeTenants?: number;
    suspendedTenants?: number;
    expiringSoon?: number;
    expiringIn30Days?: number;
    platformUsers?: number;
    revenueThisMonth?: number;
  };
  stats?: Partial<DashboardStats> & { expiringSoon?: number };
  attention?: Array<{
    id?: string;
    tenantName?: string;
    name?: string;
    planName?: string;
    plan?: string;
    expiresInLabel?: string;
    subscriptionExpiresAt?: string;
  }>;
  recent?: Array<{
    id?: string;
    name?: string;
    ownerName?: string;
    owner?: string;
    joinedLabel?: string;
    createdAt?: string;
    status?: string;
  }>;
  recentTenants?: Array<{
    id?: string;
    name?: string;
    ownerName?: string;
    owner?: string;
    joinedLabel?: string;
    createdAt?: string;
    status?: string;
  }>;
};

function formatJoinedLabel(createdAt?: string, fallbackLabel?: string): string {
  if (fallbackLabel && fallbackLabel.trim()) return fallbackLabel.trim();
  if (!createdAt) return "";
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return createdAt;
  const formatted = parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
  return `joined ${formatted}`;
}

function formatExpiresLabel(expiresAt?: string, fallbackLabel?: string): string {
  if (fallbackLabel && fallbackLabel.trim()) return fallbackLabel.trim();
  if (!expiresAt) return "Expiring soon";
  const parsed = new Date(expiresAt);
  if (Number.isNaN(parsed.getTime())) return "Expiring soon";
  const formatted = parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
  return `Expires ${formatted}`;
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

const API = process.env.NEXT_PUBLIC_APP_URL ?? "";

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<DashboardStats>({
    totalTenants: 0,
    activeTenants: 0,
    suspendedTenants: 0,
    expiringIn30Days: 0,
    platformUsers: 0,
    revenueThisMonth: 0,
  });

  const [attentionItems, setAttentionItems] = useState<AttentionItem[]>([]);
  const [recentTenants, setRecentTenants] = useState<RecentTenantItem[]>([]);

  const loadDashboard = useCallback(async (signal?: AbortSignal) => {
    try {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("token") : null;

      const res = await fetch(`${API}/api/admin/dashboard`, {
        method: "GET",
        cache: "no-store",
        credentials: "include",
        signal,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (!res.ok) return;

      const raw: unknown = await res.json().catch(() => null);
      if (!raw || typeof raw !== "object" || signal?.aborted) return;

      const data = raw as RawDashboardResponse;
      const sourceStats = data.kpis ?? data.stats;

      if (sourceStats && typeof sourceStats === "object") {
        setStats((prev) => ({
          totalTenants: Number(sourceStats.totalTenants ?? prev.totalTenants) || 0,
          activeTenants: Number(sourceStats.activeTenants ?? prev.activeTenants) || 0,
          suspendedTenants:
            Number(sourceStats.suspendedTenants ?? prev.suspendedTenants) || 0,
          expiringIn30Days:
            Number(
              sourceStats.expiringIn30Days ??
                sourceStats.expiringSoon ??
                prev.expiringIn30Days
            ) || 0,
          platformUsers: Number(sourceStats.platformUsers ?? prev.platformUsers) || 0,
          revenueThisMonth:
            Number(sourceStats.revenueThisMonth ?? prev.revenueThisMonth) || 0,
        }));
      }

      if (Array.isArray(data.attention)) {
        setAttentionItems(
          data.attention.map((item, idx) => ({
            id: item.id ?? `att_${idx}`,
            tenantName: item.tenantName ?? item.name ?? "Unknown Centre",
            planName: item.planName ?? item.plan ?? "",
            expiresInLabel: formatExpiresLabel(
              item.subscriptionExpiresAt,
              item.expiresInLabel
            ),
          }))
        );
      }

      const rawRecent = Array.isArray(data.recent)
        ? data.recent
        : Array.isArray(data.recentTenants)
          ? data.recentTenants
          : null;

      if (rawRecent) {
        setRecentTenants(
          rawRecent.map((tenant, idx) => ({
            id: tenant.id ?? `rec_${idx}`,
            name: tenant.name ?? "Unknown Centre",
            ownerName: tenant.ownerName ?? tenant.owner ?? "",
            joinedLabel: formatJoinedLabel(tenant.createdAt, tenant.joinedLabel),
            status: tenant.status ?? "Active",
          }))
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadDashboard(controller.signal);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void loadDashboard();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      controller.abort();
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [loadDashboard]);

  const cards = [
    {
      label: "Total tenants",
      value: stats.totalTenants,
      prefix: "",
      icon: Building2,
      accentBorder: "border-l-4 border-l-slate-800 hover:border-slate-300",
      iconWrap: "bg-slate-100 text-slate-700",
      barColor: "bg-slate-800",
    },
    {
      label: "Active tenants",
      value: stats.activeTenants,
      prefix: "",
      icon: Activity,
      accentBorder: "border-l-4 border-l-emerald-500 hover:border-emerald-300",
      iconWrap: "bg-emerald-50 text-emerald-600",
      barColor: "bg-emerald-500",
    },
    {
      label: "Suspended",
      value: stats.suspendedTenants,
      prefix: "",
      icon: AlertTriangle,
      accentBorder: "border-l-4 border-l-rose-500 hover:border-rose-300",
      iconWrap: "bg-rose-50 text-rose-600",
      barColor: "bg-rose-500",
    },
    {
      label: "Expiring in 30 days",
      value: stats.expiringIn30Days,
      prefix: "",
      icon: Clock,
      accentBorder: "border-l-4 border-l-amber-500 hover:border-amber-300",
      iconWrap: "bg-amber-50 text-amber-600",
      barColor: "bg-amber-500",
    },
    {
      label: "Platform users",
      value: stats.platformUsers,
      prefix: "",
      icon: Users,
      accentBorder: "border-l-4 border-l-sky-500 hover:border-sky-300",
      iconWrap: "bg-sky-50 text-sky-600",
      barColor: "bg-sky-500",
    },
    {
      label: "Revenue this month",
      value: stats.revenueThisMonth,
      prefix: "₹",
      icon: IndianRupee,
      accentBorder: "border-l-4 border-l-orange-500 hover:border-orange-300",
      iconWrap: "bg-orange-50 text-orange-600",
      barColor: "bg-orange-500",
    },
  ];

  return (
    <>
      <Topbar
        title="Platform Admin"
        subtitle="Service centres, subscriptions and revenue at a glance"
      />

      <div className="container space-y-6 pb-10">
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className={`group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg ${card.accentBorder}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-500 transition-colors duration-200 group-hover:text-slate-700">
                      {card.label}
                    </p>
                    <p className="mt-2 text-3xl font-black tracking-tight text-slate-900">
                      <CountUpNumber value={card.value} prefix={card.prefix} />
                    </p>
                  </div>

                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${card.iconWrap}`}
                  >
                    <Icon size={20} />
                  </div>
                </div>

                <div className="mt-4 h-1 w-12 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full w-full origin-left scale-x-50 transition-transform duration-300 group-hover:scale-x-100 ${card.barColor}`}
                  />
                </div>
              </div>
            );
          })}
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm transition-colors duration-200 hover:border-slate-300">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Subscriptions needing attention
              </h3>
              <p className="text-sm text-slate-500">
                Expired or ending within 30 days
              </p>
            </div>

            <Link
              href="/admin/tenants?filter=expiring"
              className="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-sm font-bold text-orange-600 transition hover:bg-orange-50 hover:text-orange-700"
            >
              Manage →
            </Link>
          </div>

          <div className="mt-4">
            {attentionItems.length === 0 ? (
              <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
                All subscriptions are healthy.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {attentionItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-lg px-2 py-3 transition hover:bg-slate-50/70"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {item.tenantName}
                      </p>
                      <p className="text-xs text-slate-500">{item.planName}</p>
                    </div>
                    <Badge tone="yellow">{item.expiresInLabel}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm transition-colors duration-200 hover:border-slate-300">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Recently added tenants
              </h3>
              <p className="text-sm text-slate-500">
                Latest service centres on the platform
              </p>
            </div>

            <Link
              href="/admin/tenants?sort=newest"
              className="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-sm font-bold text-orange-600 transition hover:bg-orange-50 hover:text-orange-700"
            >
              All tenants →
            </Link>
          </div>

          <div className="mt-4 divide-y divide-slate-100">
            {recentTenants.length === 0 ? (
              <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
                No recent tenants found.
              </p>
            ) : (
              recentTenants.map((tenant) => (
                <div
                  key={tenant.id}
                  className="flex items-center justify-between gap-4 rounded-lg px-2 py-3.5 transition hover:bg-slate-50"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {tenant.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {tenant.ownerName}
                      {tenant.joinedLabel ? ` · ${tenant.joinedLabel}` : ""}
                    </p>
                  </div>

                  <Badge tone={tenant.status === "Active" ? "green" : "red"}>
                    {tenant.status}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </>
  );
}