"use client";

import useSWR from "swr";
import type { OrderFormData } from "../components/manager/OrderForm";
import type { Order } from "./orders";

const URL = "/api/centre/orders";

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", headers: { "Content-Type": "application/json" }, ...init });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? "Could not reach the server.");
  return body;
}

/** Owner aur manager ke liye is centre ke orders, server se. Har 30 second me refresh. */
export function useCentreOrders() {
  const { data, error, mutate } = useSWR(URL, (url: string) => send<{ orders: Order[] }>(url), {
    refreshInterval: 30_000,
  });

  const act = async (id: string, body: object) => {
    try {
      await send(`${URL}/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not update the order.");
    }
    await mutate();
  };

  const createOrder = async (input: OrderFormData) => {
    const { id } = await send<{ id: string }>(URL, { method: "POST", body: JSON.stringify(input) });
    await mutate();
    return id;
  };

  return {
    orders: data?.orders ?? [],
    ready: data !== undefined || error !== undefined,
    error: error instanceof Error ? error.message : null,
    createOrder,
    acceptOrderRequest: (id: string) => act(id, { action: "accept" }),
    rejectOrderRequest: (id: string, reply: string) => act(id, { action: "reject", reply }),
    assignOrder: (id: string, staffId: string) => act(id, { action: "assign", staffId }),
    changeOrderStatus: (id: string, to: string) => act(id, { action: "status", to }),
  };
}
