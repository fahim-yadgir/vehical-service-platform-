"use client";

import { useMemo } from "react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { formatINR, formatINRShort } from "../../lib/revenue";
import type { Order } from "../../lib/orders";

const MONTHS = 6;

/** Last six months: revenue of completed orders, month of completion. */
export function monthlyRevenue(orders: Order[], now = new Date()) {
  const rows = Array.from({ length: MONTHS }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (MONTHS - 1 - i), 1);
    return {
      key: `${d.getFullYear()}-${d.getMonth()}`,
      month: d.toLocaleDateString("en-IN", { month: "short" }),
      value: 0,
    };
  });

  for (const o of orders) {
    if (o.status !== "completed") continue;
    const at = new Date(o.completedBy?.at ?? o.createdBy.at);
    const row = rows.find((r) => r.key === `${at.getFullYear()}-${at.getMonth()}`);
    if (row) row.value += o.amount;
  }
  return rows;
}

export default function RevenueChart({ orders }: { orders: Order[] }) {
  const data = useMemo(() => monthlyRevenue(orders), [orders]);

  return (
    <div className="mt-4 h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%" debounce={150}>
        <AreaChart data={data}>
          <defs>
            <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f97316" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#f97316" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f6" />
          <XAxis dataKey="month" axisLine={false} tickLine={false} />
          <YAxis axisLine={false} tickLine={false} width={56} tickFormatter={(v) => formatINRShort(Number(v))} />
          <Tooltip formatter={(v) => formatINR(Number(v))} />
          <Area type="monotone" dataKey="value" name="Revenue" stroke="#f97316" strokeWidth={3} fill="url(#rev)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}