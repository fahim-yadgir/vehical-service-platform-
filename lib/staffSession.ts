"use client";

import useSWR from "swr";
import { isClosed, type Order } from "./orders";
import type { Fix } from "./device";
import type { StaffMember } from "./staff";

const URL = "/api/centre/staff-orders";

type Workspace = {
  me: StaffMember;
  tenant: { id: string; name: string; owner: string };
  locked: boolean;
  orders: Order[];
};

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", headers: { "Content-Type": "application/json" }, ...init });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? "Could not reach the server.");
  return body;
}

/** The signed-in staff member, their service centre and ONLY the orders assigned to them (server se). */
export function useStaffWorkspace() {
  const { data, error, mutate } = useSWR(URL, (url: string) => send<Workspace>(url), { refreshInterval: 20_000 });

  const act = async (id: string, body: object) => {
    try {
      await send(`${URL}/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
    } finally {
      await mutate();
    }
  };

  const uploadProofs = async (
    id: string,
    kind: "pickup" | "delivery",
    photos: { blob: Blob; fix: Fix }[],
  ) => {
    const form = new FormData();
    form.set("kind", kind);
    form.set(
      "meta",
      JSON.stringify(photos.map(({ fix }) => ({ lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, takenAt: fix.at }))),
    );
    photos.forEach((p, i) => form.append("photo", p.blob, `photo-${i + 1}.jpg`));

    // Content-Type browser khud lagata hai, isliye yahan `send` use nahi karte.
    const res = await fetch(`${URL}/${encodeURIComponent(id)}/proofs`, { method: "POST", body: form });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    await mutate();
    if (!res.ok) throw new Error(body.error ?? "Could not save the photos.");
  };

  const orders = data?.orders ?? [];

  return {
    ready: data !== undefined || error !== undefined,
    error: error instanceof Error ? error.message : null,
    me: data?.me,
    tenant: data?.tenant,
    locked: data?.locked ?? false,
    orders,
    open: orders.filter((o) => !isClosed(o.status)),
    completed: orders.filter((o) => o.status === "completed"),
    cancelled: orders.filter((o) => o.status === "cancelled"),
    uploadProofs,
    moveOrder: (id: string, to: string) => act(id, { action: "status", to }),
    verifyDelivery: (id: string, code: string) => act(id, { action: "delivery_otp", code }),
  };
}