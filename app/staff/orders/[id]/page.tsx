"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { KeyRound, Navigation, Phone } from "lucide-react";
import Topbar from "../../../../components/navbar/Topbar";
import ProofCapture from "../../../../components/staff/ProofCapture";
import OrderDetails from "../../../../components/orders/OrderDetails";
import { useStaffWorkspace } from "../../../../lib/staffSession";
import { navigateUrl } from "../../../../lib/navigation";
import { isClosed, vehicleName } from "../../../../lib/orders";

// Leaflet needs `window`, so the map loads on the client only.
const RouteMap = dynamic(() => import("../../../../components/map/RouteMap"), {
  ssr: false,
  loading: () => <div className="grid h-[380px] place-items-center rounded-2xl bg-slate-100 text-sm text-slate-400">Loading map...</div>,
});

const NEXT_STEP: Record<string, { to: string; label: string }> = {
  pickup_otp_verified: { to: "in_transit", label: "Start trip to centre" },
  in_transit: { to: "at_centre", label: "Reached the centre" },
  delivery_otp_verified: { to: "completed", label: "Complete order" },
};

export default function StaffOrderDetails() {
  const { id } = useParams<{ id: string }>();
  const { me, orders, ready, moveOrder, verifyDelivery, uploadProofs } = useStaffWorkspace();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const order = orders.find((o) => o.id === id); // only this person's orders can be opened

  if (!order) {
    return (
      <>
        <Topbar title={ready ? "Order not found" : "Loading…"} subtitle={ready ? "This order isn't assigned to you." : ""} />
        <div className="container">
          <Link href="/staff/orders" className="btn btn-secondary min-h-12">Back to orders</Link>
        </div>
      </>
    );
  }

  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await task();
      setCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the order.");
    } finally {
      setBusy(false);
    }
  };

  const submitDelivery = (e: FormEvent) => {
    e.preventDefault();
    run(() => verifyDelivery(order.id, code));
  };

  const step = NEXT_STEP[order.status];
  const open = !isClosed(order.status);

  return (
    <>
      <Topbar title={`Order ${order.id}`} subtitle={`${vehicleName(order)} · ${order.service}`} />
      <div className="container max-w-3xl space-y-4">
        <Link href="/staff/orders" className="btn btn-secondary min-h-11">← Back</Link>

        {open && (
          <div className="grid grid-cols-2 gap-2">
            <a href={`tel:${order.customer.mobile}`} className="btn btn-secondary min-h-12">
              <Phone size={18} /> Call
            </a>
            {order.pickup && (
              <a href={navigateUrl(order.pickup)} target="_blank" rel="noreferrer" className="btn btn-secondary min-h-12">
                <Navigation size={18} /> Navigate
              </a>
            )}
          </div>
        )}

        {order.status === "driver_assigned" && !order.proofs?.pickup && (
          <ProofCapture key="pickup" order={order} kind="pickup" onSave={(p) => uploadProofs(order.id, "pickup", p)} />
        )}

        {order.status === "ready_for_delivery" && !order.proofs?.delivery && (
          <ProofCapture key="delivery" order={order} kind="delivery" onSave={(p) => uploadProofs(order.id, "delivery", p)} />
        )}

        {order.status === "driver_assigned" && order.proofs?.pickup && (
          <section className="card space-y-3 border-orange-200 p-5 text-center">
            <h2 className="font-black text-slate-900">Pickup OTP</h2>
            <p className="text-sm text-slate-600">
              Tell this OTP to the customer. Take the vehicle only after they confirm it in their app.
            </p>
            <p className="text-5xl font-black tracking-[.3em] text-slate-900">{order.pickupOtp ?? "····"}</p>
          </section>
        )}

        {order.status === "ready_for_delivery" && order.proofs?.delivery && (
          <form onSubmit={submitDelivery} className="card space-y-3 border-emerald-200 p-5">
            <h2 className="font-black text-slate-900">Deliver the vehicle</h2>
            <p className="text-sm text-slate-600">Ask the customer for their 4-digit OTP.</p>
            <input
              inputMode="numeric"
              maxLength={4}
              aria-label="Delivery OTP"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, ""));
                setError("");
              }}
              className="input min-h-14 text-center text-2xl font-black tracking-[.4em]"
              placeholder="••••"
            />
            <button type="submit" disabled={busy || code.length !== 4} className="btn btn-primary min-h-12 w-full">
              <KeyRound size={18} /> Verify &amp; hand over
            </button>
          </form>
        )}

        {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}

        {order.pickup && open && (
          <section className="card space-y-3 p-4">
            <b>Route to the customer</b>
            <RouteMap destination={order.pickup} address={order.pickup.address} />
          </section>
        )}

        <OrderDetails order={order} assignedName={me?.name} />

        {/* Agla kadam hamesha angoothe ke paas. */}
        {step && (
          <div className="sticky bottom-0 bg-white/95 pt-3 pb-[calc(0.75rem+var(--sab))]">
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => moveOrder(order.id, step.to))}
              className="btn btn-primary min-h-14 w-full"
            >
              {busy ? "Saving…" : step.label}
            </button>
          </div>
        )}
      </div>
    </>
  );
}