"use client";

import useSWR from "swr";
import type { Order } from "./orders";

export type CustomerBooking = Order & { centreName: string; staff?: { name: string; mobile: string } };

export type NewBooking = {
  centreId: string;
  vehicleId: string;
  rateId: string;
  date: string; // yyyy-mm-dd
  time: string; // HH:MM
  notes: string;
  pickup: { lat: number; lng: number; address: string };
};

const URL = "/api/customer/bookings";

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? "Could not reach the server.");
  return body;
}

/** The signed-in customer's bookings from the server. `ready` is false until it has answered. */
export function useCustomerOrders() {
  const { data, error, mutate } = useSWR(URL, (url: string) => send<{ bookings: CustomerBooking[] }>(url), {
    refreshInterval: 30_000, // centre ka jawab apne aap dikhe
  });

  const create = async (input: NewBooking) => {
    const { id } = await send<{ id: string }>(URL, { method: "POST", body: JSON.stringify(input) });
    await mutate();
    return id;
  };

  const cancel = async (id: string) => {
    await send(`${URL}/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ action: "cancel" }) });
    await mutate();
  };

  const verifyPickup = async (id: string, code: string) => {
    try {
      await send(`${URL}/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ action: "pickup_otp", code }) });
    } finally {
      await mutate();
    }
  };

  const review = async (id: string, rating: number, comment: string) => {
    try {
      await send(`${URL}/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ action: "review", rating, comment }) });
    } finally {
      await mutate();
    }
  };

  return {
    orders: data?.bookings ?? [],
    ready: data !== undefined || error !== undefined,
    error: error instanceof Error ? error.message : null,
    create,
    cancel,
    verifyPickup,
    review,
  };
}
