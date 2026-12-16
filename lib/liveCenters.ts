"use client";

import { useMemo } from "react";
import useSWR from "swr";
import type { OwnerRates } from "./ownerRates";
import type { VehicleCategory } from "./vehicleCategories";
import type { ServiceCenter } from "./serviceCenters";

/**
 * A service centre as the customer sees it, from the server (`/api/centres`).
 * The list arrives already ranked by the server (plan limit + rating); centres whose monthly order limit is used up come last, with `full` set.
 */
export type LiveCenter = ServiceCenter & {
  since: number;
  managers: number;
  staff: number;
  completedOrders: number;
  /** Vehicle categories this centre has service rates for. */
  categories: VehicleCategory[];
  rates: OwnerRates;
  full: boolean;
  acceptingOrders: boolean;
};

type ApiCentre = {
  id: string;
  name: string;
  mobile: string;
  createdAt: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  managers: number;
  staff: number;
  completedOrders: number;
  categories: VehicleCategory[];
  full: boolean;
  rating: number;
  reviewCount: number;
  rates: OwnerRates;
};

async function fetchCentres(url: string): Promise<ApiCentre[]> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Could not load service centres (${res.status}).`);
  const body = (await res.json()) as { centres: ApiCentre[] };
  return body.centres;
}

function build(c: ApiCentre): LiveCenter {
  return {
    id: c.id,
    name: c.name,
    category: "Multi-brand Garage",
    brands: [],
    services: [...new Set(c.rates.services.map((r) => r.name))],
    rating: c.rating,
    reviewCount: c.reviewCount,
    location: { lat: c.lat, lng: c.lng },
    area: c.city,
    address: [c.address, c.city, c.state, c.pincode].filter(Boolean).join(", "),
    phone: c.mobile.length === 10 ? `+91 ${c.mobile.slice(0, 5)} ${c.mobile.slice(5)}` : c.mobile,
    hours: "Call to confirm",
    pickupDrop: c.staff > 0,
    since: Number(c.createdAt.slice(0, 4)),
    managers: c.managers,
    staff: c.staff,
    completedOrders: c.completedOrders,
    categories: c.categories,
    rates: c.rates,
    full: c.full,
    acceptingOrders: !c.full,
  };
}

/** Every centre a customer can see. `ready` is false until the server has answered. */
export function useLiveCenters() {
  const { data, error } = useSWR("/api/customer/centres", fetchCentres);

  const centers = useMemo(() => (data ?? []).map(build), [data]);
  return { centers, ready: data !== undefined || error !== undefined };
}

/** Service names that at least one live centre offers. */
export const liveServiceOptions = (centers: LiveCenter[]) => [...new Set(centers.flatMap((c) => c.services))].sort();