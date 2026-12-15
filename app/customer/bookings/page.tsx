"use client";

import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";

import Topbar from "../../../components/navbar/Topbar";
import Badge from "../../../components/ui/Badge";
import { useCustomerOrders } from "../../../lib/customerOrders";
import { formatTimeSlot, money, statusLabel, statusTone, vehicleName } from "../../../lib/orders";

export default function CustomerBookings() {
  const { orders, ready, error } = useCustomerOrders();

  return (
    <>
      <Topbar title="My Bookings" subtitle="Track every service booking" />

      <div className="container max-w-3xl space-y-3 pb-28 md:!pl-6">
        {error && <p className="rounded-xl bg-rose-50 p-4 text-sm font-semibold text-rose-700">{error}</p>}

        {!ready ? (
          <p className="card p-8 text-center text-sm text-slate-500">Loading…</p>
        ) : orders.length === 0 && !error ? (
          <p className="card p-10 text-center text-sm text-slate-500">No bookings yet. Book your first service.</p>
        ) : (
          orders.map((order) => (
            <Link
              key={order.id}
              href={`/customer/bookings/${order.id}`}
              className="card flex items-center gap-3 p-4 active:bg-slate-50"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-black">{order.centreName}</p>
                  <Badge tone={statusTone(order.status)}>{statusLabel(order.status)}</Badge>
                </div>
                <p className="truncate text-sm font-semibold">
                  {vehicleName(order)} · {order.service}
                </p>
                <p className="muted text-xs">
                  {order.date} · {formatTimeSlot(order.timeSlot)} ·{" "}
                  {order.amount > 0 ? money(order.amount) : "Price to be confirmed"}
                </p>
              </div>
              <ChevronRight size={18} className="shrink-0 text-slate-400" />
            </Link>
          ))
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 p-4 pb-[calc(1rem+var(--sab))] md:static md:mx-auto md:max-w-3xl">
        <Link href="/customer/bookings/new" className="btn btn-primary min-h-12 w-full">
          <Plus size={18} /> New booking
        </Link>
      </div>
    </>
  );
}