"use client";

import { useMemo } from "react";
import Topbar from "../../../components/navbar/Topbar";
import RevenueChart from "../../../components/charts/RevenueChart";
import SectionHeading from "../../../components/ui/SectionHeading";
import { useCentreOrders } from "../../../lib/centreOrders";
import { formatINR } from "../../../lib/revenue";
import type { Order } from "../../../lib/orders";

const WAITING = ["requested", "pending"];
const STOPPED = ["cancelled", "rejected"];

const mixOf = (orders: Order[]) => {
  const count = (test: (o: Order) => boolean) => orders.filter(test).length;
  return [
    ["Completed", count((o) => o.status === "completed")],
    ["In progress", count((o) => ![...WAITING, ...STOPPED, "completed"].includes(o.status))],
    ["Waiting for response", count((o) => WAITING.includes(o.status))],
    ["Cancelled or rejected", count((o) => STOPPED.includes(o.status))],
  ] as const;
};

/** Top services by completed-order revenue. */
const topServices = (orders: Order[]) => {
  const map = new Map<string, { orders: number; revenue: number }>();
  for (const o of orders.filter((x) => x.status === "completed")) {
    const row = map.get(o.service) ?? { orders: 0, revenue: 0 };
    map.set(o.service, { orders: row.orders + 1, revenue: row.revenue + o.amount });
  }
  return [...map.entries()].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 5);
};

export default function OwnerReports() {
  const { orders, ready } = useCentreOrders();
  const mix = useMemo(() => mixOf(orders), [orders]);
  const services = useMemo(() => topServices(orders), [orders]);

  return (
    <>
      <Topbar title="Reports" subtitle="Revenue, bookings and service performance analytics" />
      <div className="container grid gap-6 lg:grid-cols-2">
        <section className="card p-6">
          <SectionHeading title="Revenue trend" description="Last six months, completed orders" />
          <RevenueChart orders={orders} />
        </section>

        <section className="card p-6">
          <SectionHeading title="Booking mix" description={`All ${orders.length} orders`} />
          {!ready ? (
            <p className="muted text-sm">Loading…</p>
          ) : orders.length === 0 ? (
            <p className="muted text-sm">No orders yet.</p>
          ) : (
            <div className="space-y-6">
              {mix.map(([label, n]) => {
                const pct = Math.round((n / orders.length) * 100);
                return (
                  <div key={label}>
                    <div className="flex justify-between text-sm">
                      <span className="font-semibold">{label}</span>
                      <b>
                        {n} · {pct}%
                      </b>
                    </div>
                    <div className="mt-2 progress-track">
                      <div className="progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="card p-6 lg:col-span-2">
          <SectionHeading title="Top services" description="By revenue from completed orders" />
          {services.length === 0 ? (
            <p className="muted text-sm">No completed orders yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {services.map(([name, row]) => (
                <div key={name} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span className="min-w-0 truncate font-semibold">{name}</span>
                  <span className="shrink-0 text-right">
                    <b>{formatINR(row.revenue)}</b>
                    <span className="muted block text-xs">{row.orders} orders</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}