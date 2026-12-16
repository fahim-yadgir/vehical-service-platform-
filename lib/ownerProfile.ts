"use client";

import useSWR from "swr";

/** Service centre details jo owner address ke saath bharta hai. Server (`/api/centre/profile`) se aati hain. */
export type OwnerProfile = {
  email: string;
  gstin: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  /** Map pin. Iske bina centre customers ko nahi dikhta. */
  lat?: number;
  lng?: number;
};

/** Server ka poora jawab: owner ki profile + read-only fields (inhe sirf admin badalta hai). */
export type CentreProfile = OwnerProfile & {
  centreName: string;
  ownerName: string;
  mobile: string;
  listed: boolean;
};

export const emptyProfile: OwnerProfile = { email: "", gstin: "", address: "", city: "", state: "Maharashtra", pincode: "" };

export const PROFILE_URL = "/api/centre/profile";

/** save() fail hone par ye throw hota hai, taaki page field-wise error dikha sake. */
export class ProfileError extends Error {
  status: number;
  fieldErrors: Record<string, string[] | undefined>;
  constructor(message: string, status: number, fieldErrors: Record<string, string[] | undefined> = {}) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

type ProfileResponse = { profile: CentreProfile };

async function request(url: string, init?: RequestInit): Promise<ProfileResponse> {
  const res = await fetch(url, { ...init, cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    details?: { fieldErrors?: Record<string, string[] | undefined> };
  } & Partial<ProfileResponse>;

  if (!res.ok || !data.profile) {
    const message =
      res.status === 401
        ? "Your session has expired. Please sign in again."
        : (data.error ?? `Request failed (${res.status}).`);
    throw new ProfileError(message, res.status, data.details?.fieldErrors);
  }
  return { profile: data.profile };
}

/** Address fields every centre must have before customers can find it. GSTIN stays optional. */
export const isProfileComplete = (p: OwnerProfile | null) =>
  !!p && !!p.address.trim() && !!p.city.trim() && !!p.state.trim() && !!p.pincode.trim();

export const hasMapPin = (p: OwnerProfile | null) => !!p && typeof p.lat === "number" && typeof p.lng === "number";

/** Customers see a centre only when the address AND the map pin are saved. */
export const isListedOnApp = (p: OwnerProfile | null) => isProfileComplete(p) && hasMapPin(p);

/**
 * Centre ka profile server se. Sab jagah ek hi SWR key hai, isliye save ke baad saare banners ek saath update hote hain.
 * `loaded` tabhi true hota hai jab data aa chuka ho (load fail hone par false rehta hai, `error` me wajah hoti hai).
 * Server tenant session se pehchanta hai, isliye tenant id bhejne ki zarurat nahi (argument sirf purane callers ke liye).
 */
export function useOwnerProfile(_tenantId?: string) {
  const { data, error, mutate } = useSWR<ProfileResponse, ProfileError>(PROFILE_URL, (url: string) => request(url), {
    revalidateOnFocus: false,
  });

  const save = async (next: OwnerProfile): Promise<CentreProfile> => {
    const res = await request(PROFILE_URL, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: next.email.trim(),
        gstin: next.gstin.trim().toUpperCase(),
        address: next.address.trim(),
        city: next.city.trim(),
        state: next.state.trim(),
        pincode: next.pincode.trim(),
        lat: next.lat,
        lng: next.lng,
      }),
    });
    await mutate(res, { revalidate: false });
    return res.profile;
  };

  return {
    profile: data?.profile ?? null,
    loaded: data !== undefined,
    error: error ?? null,
    reload: () => mutate(),
    save,
  };
}

/* --- Purana localStorage reader: sirf lib/liveCenters.ts (customer ko centres dikhana) abhi isse padhta hai. ---
   Centres dhundne wali API banne par ye hat jayega. */
const legacyKey = (tenantId: string) => `vehicle-service-platform.owner-profile.${tenantId}`;

export function loadOwnerProfile(tenantId: string): OwnerProfile | null {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(legacyKey(tenantId)) ?? "null");
    return raw && typeof raw === "object" ? { ...emptyProfile, ...(raw as Partial<OwnerProfile>) } : null;
  } catch {
    return null;
  }
}