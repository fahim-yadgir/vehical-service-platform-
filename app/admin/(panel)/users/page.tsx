"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { Search, X } from "lucide-react";
import Topbar from "@/components/navbar/Topbar";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import { formatDate } from "@/lib/revenue";
import {
  CUSTOMERS_API_URL,
  requestJson,
  type CustomerFilter,
  type CustomersListResponse,
} from "@/lib/adminCustomers";

const PAGE_SIZE = 10;

const filters: { value: CustomerFilter; label: string }[] = [
  { value: "all", label: "All customers" },
  { value: "active", label: "Active" },
  { value: "blocked", label: "Blocked" },
];

const EMPTY_COUNTS: Record<CustomerFilter, number> = { all: 0, active: 0, blocked: 0 };

const listFetcher = (url: string) => requestJson<CustomersListResponse>(url);

export default function Users() {
  const [filter, setFilter] = useState<CustomerFilter>("all");
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  // Search runs on the server, so wait until the admin stops typing.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE), filter });
  if (search) params.set("q", search);

  const { data, error, isLoading } = useSWR<CustomersListResponse>(
    `${CUSTOMERS_API_URL}?${params.toString()}`,
    listFetcher,
    { revalidateOnFocus: false, keepPreviousData: true },
  );

  const customers = data?.customers ?? [];
  const counts = data?.counts ?? EMPTY_COUNTS;
  const hasNextPage = data?.hasNextPage ?? false;

  function changeFilter(next: CustomerFilter) {
    setFilter(next);
    setPage(1);
  }

  return (
    <>
      <Topbar title="Users" subtitle="Customers who registered in the app" />
      <div className="container">
        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <label htmlFor="customer-filter" className="sr-only">
            Filter customers
          </label>
          <select
            id="customer-filter"
            value={filter}
            onChange={(e) => changeFilter(e.target.value as CustomerFilter)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 lg:hidden"
          >
            {filters.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label} ({counts[f.value] ?? 0})
              </option>
            ))}
          </select>

          <div className="hidden flex-wrap items-center gap-1.5 lg:flex" aria-label="Customer filters">
            {filters.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={filter === f.value}
                onClick={() => changeFilter(f.value)}
                className={`whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                  filter === f.value ? "bg-orange-50 text-orange-700" : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                {f.label} <span className="opacity-70">{counts[f.value] ?? 0}</span>
              </button>
            ))}
          </div>

          <div className="relative w-full min-w-[230px] sm:w-72">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, mobile or email"
              aria-label="Search name, mobile or email"
              maxLength={50}
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800"
          >
            {error instanceof Error ? error.message : "Failed to load customers from server."}
          </div>
        )}

        <div className="min-w-0 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Mobile</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Vehicles</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((customer) => (
                <tr key={customer.id} className="border-b border-slate-100">
                  <td className="px-4 py-3 font-bold">{customer.name}</td>
                  <td className="px-4 py-3">{customer.mobile}</td>
                  <td className="break-all px-4 py-3">{customer.email || "—"}</td>
                  <td className="px-4 py-3">{customer.vehicleCount}</td>
                  <td className="px-4 py-3">{formatDate(customer.createdAt.slice(0, 10))}</td>
                  <td className="px-4 py-3">
                    <Badge tone={customer.blocked ? "red" : "green"}>
                      {customer.blocked ? "Blocked" : "Active"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/users/${encodeURIComponent(customer.id)}`}
                      className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold !text-white hover:bg-slate-700"
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {isLoading && customers.length === 0 ? (
            <p className="py-10 text-center text-sm font-semibold text-slate-500">Loading customers...</p>
          ) : (
            customers.length === 0 &&
            !error && (
              <p className="py-10 text-center text-sm text-slate-500">
                {search
                  ? "No customers match your search."
                  : counts.all === 0
                    ? "No customers yet. They appear here when someone registers in the app."
                    : "No customers match this filter."}
              </p>
            )
          )}
        </div>

        <div className="mt-4 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600">Page {page}</span>
          <div className="flex items-center gap-2">
            <Button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              Previous
            </Button>
            <Button type="button" disabled={!hasNextPage} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}