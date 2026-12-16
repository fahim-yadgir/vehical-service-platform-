"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

import Topbar from "../../../../components/navbar/Topbar";
import Badge from "../../../../components/ui/Badge";
import BottomSheet from "../../../../components/ui/BottomSheet";
import ProofSection from "../../../../components/orders/ProofSection";
import ReviewCard from "@/components/customer/ReviewCard";
import { useCustomerOrders } from "../../../../lib/customerOrders";
import {
  formatOrderTime,
  formatTimeSlot,
  money,
  statusLabel,
  statusTone,
  vehicleName,
} from "../../../../lib/orders";

export default function BookingTracking() {
  const { id } = useParams<{ id: string }>();
  const { orders, ready, error, cancel, verifyPickup } = useCustomerOrders();
  const [code, setCode] = useState("");
  const [otpError, setOtpError] = useState("");
  const [checking, setChecking] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");

  const order = orders.find((item) => item.id === id);

  if (!order) {
    return (
      <>
        <Topbar title="Booking" subtitle={!ready ? "Loading…" : (error ?? "Booking not found")} />
        <div className="container md:!pl-6">
          <Link href="/customer/bookings" className="btn btn-secondary min-h-12">
            ← My bookings
          </Link>
        </div>
      </>
    );
  }

  const canCancel = ["requested", "pending", "driver_assigned"].includes(order.status);

  const confirmCancel = async () => {
    setBusy(true);
    setCancelError("");
    try {
      await cancel(order.id);
      setAsking(false);
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : "Could not cancel the booking.");
    } finally {
      setBusy(false);
    }
  };

  const submitOtp = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecking(true);
    setOtpError("");
    try {
      await verifyPickup(order.id, code);
      setCode("");
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : "Could not verify the OTP.");
    } finally {
      setChecking(false);
    }
  };

  const details = [
    ["Date", order.date],
    ["Pickup time", formatTimeSlot(order.timeSlot) || "—"],
    ["Amount", order.amount > 0 ? money(order.amount) : "To be confirmed"],
    ["Pickup address", order.pickup?.address ?? "—"],
    ...(order.notes ? [["Notes", order.notes]] : []),
  ];

  return (
    <>
      <Topbar title={`Booking ${order.id}`} subtitle={`${vehicleName(order)} · ${order.service}`} />

      <div className="container max-w-3xl space-y-4 md:!pl-6">
        <Link href="/customer/bookings" className="btn btn-secondary min-h-11">
          ← My bookings
        </Link>

        <section className="card space-y-4 p-4">
          <div className="flex items-center justify-between gap-2">
            <b className="min-w-0 truncate">{order.centreName}</b>
            <Badge tone={statusTone(order.status)}>{statusLabel(order.status)}</Badge>
          </div>
          <dl className="space-y-3 text-sm">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt className="muted text-xs">{label}</dt>
                <dd className="break-words font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {order.status === "requested" && (
          <p className="rounded-xl bg-amber-50 p-4 text-sm font-semibold text-amber-800">
            Waiting for the centre’s response.
          </p>
        )}

        {order.status === "rejected" && (
          <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">
            {order.rejectionReply || "The service centre rejected this request."}
          </p>
        )}

        {order.staff && (
          <a href={`tel:${order.staff.mobile}`} className="card flex min-h-14 items-center justify-between gap-3 p-4">
            <span>
              <span className="muted block text-xs">Your pickup person (tap to call)</span>
              <b>{order.staff.name}</b>
            </span>
            <span className="text-sm font-bold">{order.staff.mobile}</span>
          </a>
        )}

        {order.status === "driver_assigned" && order.proofs?.pickup && (
          <form onSubmit={submitOtp} className="card space-y-3 border-orange-200 p-4">
            <h2 className="font-black text-slate-900">Verify before you hand over your vehicle</h2>
            <p className="text-sm text-slate-600">Enter the 4-digit OTP shown in the staff member’s app.</p>
            <input
              inputMode="numeric"
              maxLength={4}
              aria-label="Pickup OTP"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, ""));
                setOtpError("");
              }}
              className="input min-h-14 text-center text-2xl font-black tracking-[.4em]"
              placeholder="••••"
            />
            {otpError && <p role="alert" className="text-sm font-semibold text-rose-600">{otpError}</p>}
            <button type="submit" disabled={checking || code.length !== 4} className="btn btn-primary min-h-12 w-full">
              Verify OTP
            </button>
          </form>
        )}

        {order.status === "ready_for_delivery" && order.deliveryOtp && (
          <section className="card space-y-3 border-emerald-200 p-5 text-center">
            <h2 className="font-black text-slate-900">Your vehicle is ready</h2>
            <p className="text-sm text-slate-600">Tell this OTP to the staff member only when they hand your vehicle back.</p>
            <p className="text-5xl font-black tracking-[.3em] text-slate-900">{order.deliveryOtp}</p>
          </section>
        )}

        <ProofSection order={order} />

        <ReviewCard order={order} />

        <section className="card p-4">
          <b>Updates</b>
          <ol className="mt-4 space-y-4">
            {[...order.history].reverse().map((event, index) => (
              <li key={index} className="border-l-2 border-slate-200 pl-4 text-sm">
                <p className="font-semibold">{event.text}</p>
                <p className="muted text-xs">{formatOrderTime(event.at)}</p>
              </li>
            ))}
          </ol>
        </section>

        {canCancel && (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="min-h-12 w-full rounded-xl border border-rose-200 text-sm font-bold text-rose-600"
          >
            Cancel booking
          </button>
        )}
      </div>

      <BottomSheet
        open={asking}
        onClose={() => setAsking(false)}
        title="Cancel this booking?"
        footer={
          <>
            <button type="button" className="btn btn-secondary min-h-12 flex-1" onClick={() => setAsking(false)}>
              Keep it
            </button>
            <button type="button" className="btn btn-danger min-h-12 flex-1" disabled={busy} onClick={confirmCancel}>
              {busy ? "Cancelling…" : "Cancel booking"}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600">The centre will see this booking as cancelled.</p>
        {cancelError && <p className="mt-3 text-sm font-semibold text-rose-600">{cancelError}</p>}
      </BottomSheet>
    </>
  );
}