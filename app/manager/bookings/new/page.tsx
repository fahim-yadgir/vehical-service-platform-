"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Topbar from "../../../../components/navbar/Topbar";
import OrderForm, { type OrderFormData } from "../../../../components/manager/OrderForm";
import { useOwnerSubscription } from "../../../../lib/ownerTenant";
import { useOwnerRates } from "../../../../lib/ownerRates";
import { useCentreOrders } from "../../../../lib/centreOrders";

export default function NewOrderPage() {
  const router = useRouter();
  const sub = useOwnerSubscription();
  const tenantId = sub?.tenant.id;
  const { rates } = useOwnerRates(tenantId);
  const { createOrder } = useCentreOrders();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);


  const submit = async (d: OrderFormData) => {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const id = await createOrder(d);
      router.push(`/manager/bookings/${id}/bill`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the sale.");
      setSaving(false);
    }
  };

  return (
    <>
      <Topbar title="Walk-in sale" subtitle="Record a walk-in sale, then make its bill" />
      <div className="container max-w-3xl space-y-5">
        <Link href="/manager/bookings" className="text-sm font-semibold underline">
          ← Back to orders
        </Link>
        {error && (
          <p role="alert" className="rounded-2xl bg-rose-50 p-4 text-sm font-semibold text-rose-700">
            {error}
          </p>
        )}
        <OrderForm services={rates?.services ?? []} saving={saving} onSubmit={submit} />
      </div>
    </>
  );
}