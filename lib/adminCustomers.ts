// Types and fetch helper for the admin Users page (customers from CUSTOMER_DB).

export const CUSTOMERS_API_URL = `${process.env.NEXT_PUBLIC_APP_URL}/api/admin/customer`;

export type CustomerFilter = "all" | "active" | "blocked";

export type CustomerRow = {
  id: string;
  name: string;
  mobile: string;
  email: string | null;
  blocked: boolean;
  vehicleCount: number;
  createdAt: string;
};

export type CustomerVehicle = {
  id: string;
  type: string;
  brand: string;
  model: string;
  registrationNo: string;
  year: number | null;
  lastService: string | null;
};

export type CustomerDetail = CustomerRow & {
  homeAddress: string | null;
  blockedReason: string | null;
  blockedAt: string | null;
  vehicles: CustomerVehicle[];
};

export type CustomersListResponse = {
  customers: CustomerRow[];
  page: number;
  limit: number;
  hasNextPage: boolean;
  counts: Record<CustomerFilter, number>;
};

export type CustomerDetailResponse = { customer: CustomerDetail };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...((init?.headers as Record<string, string> | undefined) ?? {}),
    },
  });
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (data as { error?: string }).error ?? `Request failed (${res.status}).`;
    throw new ApiError(message, res.status);
  }
  return data as T;
}