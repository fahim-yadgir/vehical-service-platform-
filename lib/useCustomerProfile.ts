"use client";

import { useEffect } from "react";
import useSWR from "swr";
import { saveLocation, type SavedLocation } from "./customerLocation";
import { loadProfile, saveProfile, type CustomerProfile } from "./customerProfile";

export type ServerProfile = Omit<CustomerProfile, "gender"> & { location: SavedLocation | null };

const URL = "/api/customer/profile";

async function request(init?: RequestInit): Promise<ServerProfile> {
  const res = await fetch(URL, { cache: "no-store", ...init });
  const body = (await res.json().catch(() => ({}))) as { profile?: ServerProfile; error?: string };
  if (!res.ok || !body.profile) throw new Error(body.error ?? "Could not reach your profile.");
  return body.profile;
}

/**
 * Customer profile server se. Booking, dashboard aur menu abhi localStorage padhte hain,
 * isliye server ka data wahan bhi cache kar dete hain.
 */
export function useCustomerProfile() {
  const { data, error, mutate } = useSWR<ServerProfile>(URL, () => request(), { revalidateOnFocus: false });

  useEffect(() => {
    if (!data) return;
    const { location, ...fields } = data;
    saveProfile({ ...loadProfile(), ...fields });
    if (location) saveLocation(location);
  }, [data]);

  const save = async (next: ServerProfile) => {
    const saved = await request({
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...next, age: next.age ? Number(next.age) : null }),
    });
    await mutate(saved, { revalidate: false });
  };

  return { profile: data ?? null, error: error instanceof Error ? error.message : null, save };
}
