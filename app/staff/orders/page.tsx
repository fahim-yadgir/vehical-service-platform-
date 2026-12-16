"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import Topbar from "../../../components/navbar/Topbar";
import Badge from "../../../components/ui/Badge";
import { useStaffWorkspace } from "../../../lib/staffSession";
import { formatTimeSlot, isClosed, statusLabel, statusTone, vehicleName, type Order } from "../../../lib/orders";

type Filter = "open" | "completed" | "cancelled" | "all";

const tabs: { value: Filter; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "completed", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
  { value: "all", label: "All" },
];

const inFilter = (o: Order, f: Filter) =>
  f === "all" ? true : f === "open" ? !isClosed(o.status) : o.status === f;

export default function StaffOrders() {
  const { orders } = useStaffWorkspace();
  const [filter, setFilter] = useState<Filter>("open");
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const shown = orders.filter(
    (o) =>
      inFilter(o, filter) &&
      (!q || [o.id, o.customer.name, o.customer.mobile, o.vehicle.registrationNo, vehicleName(o)].some((v) => v.toLowerCase().includes(q))),
  );

  return (
    <>
      <Topbar title="My Orders" subtitle="Only the orders assigned to you" />
      <div className="container max-w-3xl space-y-3">
        <div className="grid grid-cols-4 gap-1" aria-label="Order filters">
          {tabs.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={filter === t.value}
              onClick={() => setFilter(t.value)}
              className={`min-h-11 rounded-lg text-xs font-semibold ${
                filter === t.value ? "bg-orange-50 text-orange-700" : "text-slate-600"
              }`}
            >
              {t.label} <span className="opacity-70">{orders.filter((o) => inFilter(o, t.value)).length}</span>
            </button>
          ))}
        </div>

        <input
          type="search"
          maxLength={32}
          aria-label="Search orders"
          className="input min-h-12 text-base"
          placeholder="Search order, customer, vehicle…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {shown.map((o) => (
          <Link key={o.id} href={`/staff/orders/${o.id}`} className="card flex items-center gap-3 p-4 active:bg-slate-50">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-black">{o.customer.name}</p>
                <Badge tone={statusTone(o.status)}>{statusLabel(o.status)}</Badge>
              </div>
              <p className="truncate text-sm font-semibold">
                {vehicleName(o)} · {o.vehicle.registrationNo}
              </p>
              <p className="muted text-xs">
                {o.date} {formatTimeSlot(o.timeSlot)} · {o.service}
              </p>
            </div>
            <ChevronRight size={18} className="shrink-0 text-slate-400" />
          </Link>
        ))}

        {shown.length === 0 && (
          <p className="py-8 text-center text-sm text-slate-500">
            {orders.length === 0 ? "No orders have been assigned to you yet." : "No orders match this filter."}
          </p>
        )}
      </div>
    </>
  );
}