"use client";

import useSWR from "swr";
import type { VehicleKind } from "./serviceCenterProfiles";

/** Which vehicles a rate is for. "Car" = 4 wheeler, "Bike" = 2 wheeler (same words as the customer page). */
export type RateVehicle = VehicleKind | "Both";

/** One rate the owner fixes, e.g. "Oil Change" for 799 on a 4 wheeler. A price of 0 means "Free". */
export type RateItem = { id: string; name: string; price: number; note?: string; vehicle: RateVehicle };

export const vehicleLabel: Record<RateVehicle, string> = {
  Car: "4 Wheeler (Car)",
  Bike: "2 Wheeler (Bike)",
  Both: "2 & 4 Wheeler",
};
const vehicleShort: Record<RateVehicle, string> = { Car: "4W", Bike: "2W", Both: "" };

/** Does this rate show when the customer picks this vehicle type? */
export const rateAppliesTo = (r: Pick<RateItem, "vehicle">, kind: VehicleKind) =>
  r.vehicle === "Both" || r.vehicle === kind;

/** Two rates for the same work may not cover the same vehicle. */
export const vehiclesOverlap = (a: RateVehicle, b: RateVehicle) =>
  a === "Both" || b === "Both" || a === b;

/** "Oil Change (4W)", or just "Oil Change" for a rate that covers both. Used where a rate becomes an order item. */
export const rateDisplayName = (r: Pick<RateItem, "name" | "vehicle">) =>
  r.vehicle === "Both" ? r.name : `${r.name} (${vehicleShort[r.vehicle]})`;

export type OwnerRates = { services: RateItem[]; facilities: RateItem[] };
export type RateGroup = keyof OwnerRates;

export const emptyRates: OwnerRates = { services: [], facilities: [] };

/** Quick-add suggestions on the My Rates page. */
export const facilitySuggestions = [
  "Pickup & drop",
  "Inspection / diagnosis",
  "Towing / roadside assistance",
  "Car wash add-on",
  "Express service (same day)",
  "Waiting lounge",
];

const key = (tenantId: string) => `vehicle-service-platform.rates.${tenantId}`;

const asItems = (value: unknown): RateItem[] =>
  Array.isArray(value)
    ? value.flatMap((v) => {
        const r = v as Partial<RateItem> | null;
        const vehicle: RateVehicle = r?.vehicle === "Car" || r?.vehicle === "Bike" ? r.vehicle : "Both";
        return r && typeof r.id === "string" && typeof r.name === "string" && typeof r.price === "number"
          ? [
              {
                id: r.id,
                name: r.name,
                price: r.price,
                note: typeof r.note === "string" && r.note.length > 0 ? r.note : undefined,
                vehicle,
              },
            ]
          : [];
      })
    : [];

/** Rates the owner of this tenant saved in localStorage, or null when none were saved yet. Sirf lib/liveCenters.ts isse padhta hai. */
export function loadOwnerRates(tenantId: string): OwnerRates | null {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(key(tenantId)) ?? "null");
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    return { services: asItems(r.services), facilities: asItems(r.facilities) };
  } catch {
    return null;
  }
}

/**
 * Demo link between the customer list (mock centres sc1, sc2 ...) and tenants (TEN001, TEN002 ...)
 * until the backend returns the tenant id with each centre.
 */
export const tenantIdForCenter = (centerId: string) => `TEN${centerId.replace(/\D/g, "").padStart(3, "0")}`;
export const centerIdForTenant = (tenantId: string) => `sc${Number(tenantId.replace(/\D/g, "")) || 0}`;

export const rateLabel = (price: number) => (price === 0 ? "Free" : `₹${price.toLocaleString("en-IN")}`);

const RATES_API = "/api/centre/rates";

const NETWORK_MESSAGE = "Could not reach the server. Check your connection and try again.";
const SESSION_MESSAGE = "Your session has expired. Please sign in again.";

type ApiBody = {
  rates?: { services?: unknown; facilities?: unknown };
  rate?: RateItem;
  error?: string;
  details?: { fieldErrors?: Record<string, string[] | undefined> };
};

/** fetch jo network fail hone par bhi padhne layak message deta hai. */
async function call(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { cache: "no-store", ...init });
  } catch {
    throw new Error(NETWORK_MESSAGE);
  }
}

/** Server ke jawab se message: 401 par session, 400 par pehle field ka error, warna server ka `error`. */
async function failure(res: Response, fallback: string): Promise<Error> {
  if (res.status === 401) return new Error(SESSION_MESSAGE);
  const body = (await res.json().catch(() => null)) as ApiBody | null;
  const fieldError = Object.values(body?.details?.fieldErrors ?? {}).find((v) => v?.length)?.[0];
  return new Error(fieldError ?? body?.error ?? fallback);
}

async function fetchRates(url: string): Promise<OwnerRates> {
  const res = await call(url);
  if (!res.ok) throw await failure(res, "Failed to load rates.");
  const body = (await res.json().catch(() => ({}))) as ApiBody;
  return {
    services: asItems(body.rates?.services),
    facilities: asItems(body.rates?.facilities),
  };
}

/** Saved rates of a tenant backed by /api/centre/rates via SWR. */
export function useOwnerRates(_tenantId?: string) {
  const { data, error, mutate } = useSWR<OwnerRates>(RATES_API, fetchRates, {
    revalidateOnFocus: false,
  });

  const saveRate = async (group: RateGroup, rate: RateItem): Promise<RateItem> => {
    const exists = (data?.[group] ?? []).some((r) => r.id === rate.id);
    const note = rate.note?.trim();

    const fields = {
      name: rate.name.trim(),
      price: rate.price,
      ...(note ? { note } : {}),
      vehicle: rate.vehicle,
    };
    // Naye rate me `kind` bhi jaata hai, edit me nahi. Server id khud banata hai.
    const payload = exists ? fields : { kind: group === "services" ? "service" : "facility", ...fields };

    const res = await call(exists ? `${RATES_API}/${encodeURIComponent(rate.id)}` : RATES_API, {
      method: exists ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw await failure(res, exists ? "Failed to update rate." : "Failed to add rate.");

    const body = (await res.json().catch(() => null)) as ApiBody | null;
    await mutate();
    return body?.rate ?? rate;
  };

  const removeRate = async (id: string): Promise<void> => {
    const res = await call(`${RATES_API}/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) throw await failure(res, "Failed to delete rate.");
    await mutate();
  };

  return {
    rates: data ?? null,
    // Sirf tab true jab data aa chuka ho. Load fail ho to false rehta hai aur `error` me wajah hoti hai.
    loaded: data !== undefined,
    error: error instanceof Error ? error.message : null,
    saveRate,
    removeRate,
    mutate,
  };
}