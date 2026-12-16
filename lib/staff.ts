"use client";

import useSWR from "swr";

/** Manager ya Staff / Driver. Server ke "manager" aur "staff" roles ka frontend naam. */
export type StaffRole = "Manager" | "staff";

export type StaffMember = {
  id: string;
  tenantId: string;
  name: string;
  mobile: string;
  email?: string;
  role: StaffRole;
  status: "Active" | "Suspended";
  createdAt: string; // yyyy-mm-dd
};

/** Naye member ke liye server ek baar temporary password deta hai. Ise WhatsApp par bhejna hai, dobara nahi milta. */
export type StaffCredentials = { mobile: string; temporaryPassword: string };

export type NewMember = { name: string; mobile: string; email?: string; role: StaffRole };
export type MemberChanges = { name?: string; email?: string; status?: "Active" | "Suspended" };

const STAFF_API = "/api/centre/staff";
const NETWORK_MESSAGE = "Could not reach the server. Check your connection and try again.";
const SESSION_MESSAGE = "Your session has expired. Please sign in again.";

type ApiBody = {
  staff?: StaffMember[];
  member?: StaffMember | null;
  credentials?: StaffCredentials;
  error?: string;
  details?: { fieldErrors?: Record<string, string[] | undefined> };
};

async function call(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { cache: "no-store", ...init });
  } catch {
    throw new Error(NETWORK_MESSAGE);
  }
}

async function failure(res: Response, fallback: string): Promise<Error> {
  if (res.status === 401) return new Error(SESSION_MESSAGE);
  const body = (await res.json().catch(() => null)) as ApiBody | null;
  const fieldError = Object.values(body?.details?.fieldErrors ?? {}).find((v) => v?.length)?.[0];
  return new Error(fieldError ?? body?.error ?? fallback);
}

async function send(url: string, method: string, payload: unknown, fallback: string): Promise<ApiBody> {
  const res = await call(url, {
    method,
    ...(payload === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }),
  });
  if (!res.ok) throw await failure(res, fallback);
  return (await res.json().catch(() => ({}))) as ApiBody;
}

async function fetchStaff(url: string): Promise<StaffMember[]> {
  const res = await call(url);
  if (!res.ok) throw await failure(res, "Failed to load the team.");
  const body = (await res.json().catch(() => ({}))) as ApiBody;
  return Array.isArray(body.staff) ? body.staff : [];
}

/** Owner, managers aur staff ka count. `total` me owner bhi hai. */
export function teamCounts(list: StaffMember[]) {
  const managers = list.filter((m) => m.role === "Manager").length;
  return { managers, staff: list.length - managers, total: 1 + list.length };
}

/**
 * Is centre ki team server se (`/api/centre/staff`). Owner ko managers aur staff dono milte hain, manager ko sirf staff.
 * `loaded` tabhi true jab list aa chuki ho. Har badlav ke baad list apne aap dobara load hoti hai.
 */
export function useStaff() {
  const { data, error, mutate } = useSWR<StaffMember[]>(STAFF_API, fetchStaff, { revalidateOnFocus: false });

  const createMember = async (input: NewMember): Promise<{ member: StaffMember | null; credentials: StaffCredentials }> => {
    const body = await send(
      STAFF_API,
      "POST",
      { name: input.name.trim(), mobile: input.mobile, email: input.email?.trim() ?? "", role: input.role === "Manager" ? "manager" : "staff" },
      "Could not add the team member.",
    );
    if (!body.credentials) throw new Error("Could not add the team member.");
    await mutate();
    return { member: body.member ?? null, credentials: body.credentials };
  };

  const updateMember = async (id: string, changes: MemberChanges): Promise<StaffMember | null> => {
    const body = await send(`${STAFF_API}/${encodeURIComponent(id)}`, "PATCH", changes, "Could not save the changes.");
    await mutate();
    return body.member ?? null;
  };

  const resetPassword = async (id: string): Promise<StaffCredentials> => {
    const body = await send(`${STAFF_API}/${encodeURIComponent(id)}/reset-password`, "POST", undefined, "Could not reset the password.");
    if (!body.credentials) throw new Error("Could not reset the password.");
    return body.credentials;
  };

  const removeMember = async (id: string): Promise<void> => {
    await send(`${STAFF_API}/${encodeURIComponent(id)}`, "DELETE", undefined, "Could not remove the team member.");
    await mutate();
  };

  return {
    staff: data ?? null,
    loaded: data !== undefined,
    error: error instanceof Error ? error.message : null,
    reload: () => mutate(),
    createMember,
    updateMember,
    resetPassword,
    removeMember,
  };
}