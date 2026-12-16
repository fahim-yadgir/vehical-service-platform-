"use client";

import { useState } from "react";
import useSWR from "swr";
import { Plus, Printer, Trash2 } from "lucide-react";
import { formatINR } from "../../lib/revenue";

type Item = { description: string; qty: number; rate: number };

type BillData = {
  centre: { name?: string; mobile?: string; address?: string; city?: string; state?: string; pincode?: string; gstin?: string };
  order: {
    id: string;
    customer: { name: string; mobile: string };
    vehicle: string;
    service: string;
    date: string;
    amount: number;
    billable: boolean;
  };
  bill: {
    number: string;
    items: Item[];
    subtotal: number;
    gstPercent: number;
    gstAmount: number;
    total: number;
    createdBy: string;
    createdAt: string;
  } | null;
};

const fetcher = async (url: string) => {
  const res = await fetch(url, { cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as BillData & { error?: string };
  if (!res.ok) throw new Error(body.error ?? "Could not load the bill.");
  return body;
};

const day = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

// Print par sirf bill dikhe, baaki page (menu, buttons) chhup jaye.
const PRINT_CSS = `
@page { size: A4; margin: 12mm; }
@media print {
  body * { visibility: hidden !important; }
  .invoice-print, .invoice-print * { visibility: visible !important; }
  .invoice-print { position: absolute; left: 0; top: 0; width: 100%; border: 0 !important; box-shadow: none !important; }
}`;

function Invoice({ data }: { data: BillData & { bill: NonNullable<BillData["bill"]> } }) {
  const { centre, order, bill } = data;
  const address = [centre.address, centre.city, centre.state, centre.pincode].filter(Boolean).join(", ");

  return (
    <article className="invoice-print card space-y-6 bg-white p-5 text-slate-900 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h2 className="text-2xl font-black">{centre.name}</h2>
          {address && <p className="mt-1 max-w-sm text-sm text-slate-600">{address}</p>}
          {centre.mobile && <p className="text-sm text-slate-600">Phone: {centre.mobile}</p>}
          {centre.gstin && <p className="text-sm font-semibold text-slate-700">GSTIN: {centre.gstin}</p>}
        </div>
        <div className="text-right">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{bill.gstPercent ? "Tax invoice" : "Invoice"}</p>
          <p className="text-xl font-black">{bill.number}</p>
          <p className="text-sm text-slate-600">Date: {day(bill.createdAt)}</p>
        </div>
      </header>

      <section className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs font-bold uppercase text-slate-400">Billed to</p>
          <p className="font-bold">{order.customer.name}</p>
          <p className="text-slate-600">{order.customer.mobile}</p>
        </div>
        <div>
          <p className="text-xs font-bold uppercase text-slate-400">Vehicle</p>
          <p className="font-bold">{order.vehicle}</p>
          <p className="text-slate-600">Service date: {day(order.date)}</p>
        </div>
      </section>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-300 text-xs uppercase text-slate-500">
              <th className="py-2 pr-2">#</th>
              <th className="py-2 pr-2">Description</th>
              <th className="py-2 pr-2 text-right">Qty</th>
              <th className="py-2 pr-2 text-right">Rate</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {bill.items.map((item, i) => (
              <tr key={i} className="border-b border-slate-100">
                <td className="py-2 pr-2 text-slate-500">{i + 1}</td>
                <td className="py-2 pr-2 font-semibold">{item.description}</td>
                <td className="py-2 pr-2 text-right">{item.qty}</td>
                <td className="py-2 pr-2 text-right">{formatINR(item.rate)}</td>
                <td className="py-2 text-right font-semibold">{formatINR(item.qty * item.rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="ml-auto w-full max-w-xs space-y-1 text-sm">
        <div className="flex justify-between">
          <dt className="text-slate-600">Subtotal</dt>
          <dd className="font-semibold">{formatINR(bill.subtotal)}</dd>
        </div>
        {bill.gstPercent > 0 && (
          <div className="flex justify-between">
            <dt className="text-slate-600">GST ({bill.gstPercent}%)</dt>
            <dd className="font-semibold">{formatINR(bill.gstAmount)}</dd>
          </div>
        )}
        <div className="flex justify-between border-t border-slate-300 pt-2 text-lg font-black">
          <dt>Total</dt>
          <dd>{formatINR(bill.total)}</dd>
        </div>
      </dl>

      <footer className="border-t border-slate-200 pt-4 text-center text-xs text-slate-500">
        Thank you for choosing {centre.name}. This is a computer-generated invoice.
      </footer>
    </article>
  );
}

function BillForm({ data, orderId, onSaved }: { data: BillData; orderId: string; onSaved: () => void }) {
  const [items, setItems] = useState<{ description: string; qty: string; rate: string }[]>([
    { description: data.order.service, qty: "1", rate: String(data.order.amount) },
  ]);
  const [gst, setGst] = useState("0");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const parsed = items.map((i) => ({ description: i.description.trim(), qty: Number(i.qty), rate: Number(i.rate) }));
  const subtotal = parsed.reduce((s, i) => s + (Number.isFinite(i.qty * i.rate) ? i.qty * i.rate : 0), 0);
  const gstAmount = Math.round((subtotal * Number(gst)) / 100);

  const set = (index: number, key: "description" | "qty" | "rate", value: string) =>
    setItems((list) => list.map((item, i) => (i === index ? { ...item, [key]: value } : item)));

  const save = async () => {
    if (saving) return;
    if (parsed.some((i) => !i.description || !Number.isInteger(i.qty) || i.qty < 1 || !Number.isInteger(i.rate) || i.rate < 0)) {
      return setError("Fill every item: a description, a quantity of 1 or more and a rate.");
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/centre/orders/${encodeURIComponent(orderId)}/bill`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: parsed, gstPercent: Number(gst) }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not save the bill.");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the bill.");
      setSaving(false);
    }
  };

  return (
    <section className="card space-y-5 p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-black">Make the bill</h2>
        <p className="muted text-sm">
          {data.order.customer.name} · {data.order.vehicle}. A saved bill cannot be edited.
        </p>
      </div>

      <div className="space-y-3">
        {items.map((item, i) => (
          <div key={i} className="grid grid-cols-[1fr_4.5rem_6rem_2.5rem] items-end gap-2">
            <label className="block text-xs">
              <span className="muted mb-1 block">Item</span>
              <input className="input min-h-11" maxLength={100} value={item.description} onChange={(e) => set(i, "description", e.target.value)} />
            </label>
            <label className="block text-xs">
              <span className="muted mb-1 block">Qty</span>
              <input className="input min-h-11" inputMode="numeric" value={item.qty} onChange={(e) => set(i, "qty", e.target.value.replace(/\D/g, ""))} />
            </label>
            <label className="block text-xs">
              <span className="muted mb-1 block">Rate (₹)</span>
              <input className="input min-h-11" inputMode="numeric" value={item.rate} onChange={(e) => set(i, "rate", e.target.value.replace(/\D/g, ""))} />
            </label>
            <button
              type="button"
              aria-label="Remove item"
              disabled={items.length === 1}
              onClick={() => setItems((list) => list.filter((_, n) => n !== i))}
              className="grid min-h-11 place-items-center rounded-xl border border-slate-200 text-slate-500 disabled:opacity-30"
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        {items.length < 30 && (
          <button
            type="button"
            onClick={() => setItems((list) => [...list, { description: "", qty: "1", rate: "" }])}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-orange-600"
          >
            <Plus size={16} /> Add item (parts, labour…)
          </button>
        )}
      </div>

      <label className="block max-w-[12rem] text-sm">
        <span className="muted mb-1 block text-xs">GST</span>
        <select className="input min-h-11" value={gst} onChange={(e) => setGst(e.target.value)}>
          <option value="0">No GST</option>
          {[5, 12, 18, 28].map((p) => (
            <option key={p} value={p}>
              {p}%
            </option>
          ))}
        </select>
      </label>

      <dl className="ml-auto max-w-xs space-y-1 text-sm">
        <div className="flex justify-between"><dt className="text-slate-600">Subtotal</dt><dd className="font-semibold">{formatINR(subtotal)}</dd></div>
        {Number(gst) > 0 && <div className="flex justify-between"><dt className="text-slate-600">GST ({gst}%)</dt><dd className="font-semibold">{formatINR(gstAmount)}</dd></div>}
        <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-black"><dt>Total</dt><dd>{formatINR(subtotal + gstAmount)}</dd></div>
      </dl>

      {error && <p role="alert" className="text-sm font-semibold text-rose-600">{error}</p>}
      <button type="button" onClick={save} disabled={saving} className="btn btn-primary min-h-12 w-full sm:w-auto">
        {saving ? "Saving…" : "Save bill"}
      </button>
    </section>
  );
}

/** Ek order ka bill: banao, dekho aur print karo. Owner aur manager dono isi ko use karte hain. */
export default function BillView({ orderId }: { orderId: string }) {
  const { data, error, mutate } = useSWR<BillData>(`/api/centre/orders/${encodeURIComponent(orderId)}/bill`, fetcher, {
    revalidateOnFocus: false,
  });

  if (error) return <p className="card p-6 text-sm font-semibold text-rose-700">{error.message}</p>;
  if (!data) return <p className="card p-8 text-center text-sm text-slate-500">Loading…</p>;

  if (data.bill) {
    return (
      <div className="space-y-4">
        <style>{PRINT_CSS}</style>
        <button type="button" onClick={() => window.print()} className="btn btn-primary min-h-12">
          <Printer size={18} /> Print bill
        </button>
        <Invoice data={{ ...data, bill: data.bill }} />
      </div>
    );
  }

  if (!data.order.billable) {
    return (
      <p className="card p-6 text-sm text-slate-600">
        The bill can be made once the vehicle is ready for delivery. Move the order to <b>Ready for delivery</b> first.
      </p>
    );
  }

  return <BillForm data={data} orderId={orderId} onSaved={() => mutate()} />;
}
