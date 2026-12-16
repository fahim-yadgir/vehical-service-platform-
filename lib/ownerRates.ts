"use client";

import useSWR from "swr";
import { categoryName, isVehicleCategory, type VehicleCategory } from "./vehicleCategories";

/** Which vehicle category a rate is for. A rate is always for ONE category; the same service gets one row per category. */
export type RateVehicle = VehicleCategory;

/** One rate the owner fixes, e.g. "Oil Change" for 799 on a Car. A price of 0 means "Free". */
export type RateItem = { id: string; name: string; price: number; note?: string; vehicle: RateVehicle };

export const vehicleLabel = (v: RateVehicle) => categoryName(v);

/** Does this rate show when the customer picks this vehicle category? */
export const rateAppliesTo = (r: Pick<RateItem, "vehicle">, kind: VehicleCategory) => r.vehicle === kind;

export type OwnerRates = { services: RateItem[]; facilities: RateItem[] };
export type RateGroup = keyof OwnerRates;

export const emptyRates: OwnerRates = { services: [], facilities: [] };

/** New rate: one name, and a price for each category the owner ticked. */
export type NewRates = { name: string; note?: string; prices: { vehicle: RateVehicle; price: number }[] };

/** Quick-add suggestions on the My Rates page. */
export const facilitySuggestions = [
  "Pickup & drop",
  "Inspection / diagnosis",
  "Towing / roadside assistance",
  "Car wash add-on",
  "Express service (same day)",
  "Waiting lounge",
];

const asItems = (value: unknown): RateItem[] =>
  Array.isArray(value)
    ? value.flatMap((v) => {
        const r = v as Partial<RateItem> | null;
        return r && typeof r.id === "string" && typeof r.name === "string" && typeof r.price === "number" && isVehicleCategory(r.vehicle)
          ? [
              {
                id: r.id,
                name: r.name,
                price: r.price,
                note: typeof r.note === "string" && r.note.length > 0 ? r.note : undefined,
                vehicle: r.vehicle,
              },
            ]
          : [];
      })
    : [];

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

/** Server ke jawab se message: 401 par session, warna server ka `error`. */
async function failure(res: Response, fallback: string): Promise<Error> {
  if (res.status === 401) return new Error(SESSION_MESSAGE);
  const body = (await res.json().catch(() => null)) as ApiBody | null;
  return new Error(body?.error ?? fallback);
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

  /** Add one service with a price per category. */
  const addRates = async (group: RateGroup, input: NewRates): Promise<void> => {
    const note = input.note?.trim();
    const res = await call(RATES_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: group === "services" ? "service" : "facility",
        name: input.name.trim(),
        ...(note ? { note } : {}),
        prices: input.prices,
      }),
    });
    if (!res.ok) throw await failure(res, "Failed to add rate.");
    await mutate();
  };

  /** Change one saved rate (one name + one category). */
  const saveRate = async (rate: RateItem): Promise<RateItem> => {
    const note = rate.note?.trim();
    const res = await call(`${RATES_API}/${encodeURIComponent(rate.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: rate.name.trim(), price: rate.price, ...(note ? { note } : {}), vehicle: rate.vehicle }),
    });
    if (!res.ok) throw await failure(res, "Failed to update rate.");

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
    addRates,
    saveRate,
    removeRate,
    mutate,
  };
}