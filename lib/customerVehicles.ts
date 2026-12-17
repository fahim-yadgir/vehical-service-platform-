"use client";
import useSWR from "swr";
import type { Order } from "./orders";
import type { VehicleCategory } from "./vehicleCategories";

export type CustomerVehicle = {
  id: string;
  category: VehicleCategory;
  brand: string;
  model: string;
  type: string;
  registration: string;
  year: number;
  lastService: string;
  chassisNo?: string;
  engineNo?: string;
  health?: number;
};

export type NewVehicle = {
  category: VehicleCategory;
  type: string;
  brand: string;
  model: string;
  registration: string;
  year: number | null;
  chassisNo: string;
  engineNo: string;
};

const URL = "/api/customer/vehicles";

async function fetchVehicles(url: string): Promise<CustomerVehicle[]> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load vehicles.");
  return ((await res.json()) as { vehicles: CustomerVehicle[] }).vehicles;
}

/** Shared by dashboard, vehicles, booking and history pages. `ready` is false until the server has answered. */
export function useVehicles() {
  const { data, error, mutate } = useSWR(URL, fetchVehicles, { revalidateOnFocus: false });

  const addVehicle = async (input: NewVehicle) => {
    const res = await fetch(URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error ?? "Could not save the vehicle.");
    }
    await mutate();
  };

  return { vehicles: data ?? [], addVehicle, ready: data !== undefined || error !== undefined };
}

export const vehicleName = (v: CustomerVehicle) => `${v.brand} ${v.model}`;

/** Real orders of one vehicle, matched by registration number. */
export const ordersForVehicle = (orders: Order[], v?: CustomerVehicle) =>
  v ? orders.filter((o) => o.vehicle.registrationNo.trim().toLowerCase() === v.registration.trim().toLowerCase()) : [];