"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import useSWR from "swr";
import Topbar from "@/components/navbar/Topbar";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import { isEmail } from "@/lib/validators";
import { formatDate } from "@/lib/revenue";
import {
  ApiError,
  CUSTOMERS_API_URL,
  requestJson,
  type CustomerDetailResponse,
} from "@/lib/adminCustomers";

const detailFetcher = (url: string) => requestJson<CustomerDetailResponse>(url);

type Busy = "save" | "block" | "delete" | "reset" | null;

export default function CustomerPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const customerUrl = `${CUSTOMERS_API_URL}/${encodeURIComponent(id)}`;

  const { data, error: loadError, isLoading, mutate } = useSWR<CustomerDetailResponse>(
    customerUrl,
    detailFetcher,
    { revalidateOnFocus: false },
  );
  const customer = data?.customer;

  const [notice, setNotice] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tempPassword, setTempPassword] = useState("");

  async function update(body: Record<string, unknown>) {
    const res = await requestJson<CustomerDetailResponse>(customerUrl, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    await mutate(res, { revalidate: false });
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name")).trim();
    const email = String(form.get("email")).trim();
    if (!name) return setError("Enter the name.");
    if (email && !isEmail(email)) return setError("Enter a valid email address.");

    setError("");
    setBusy("save");
    try {
      await update({ name, email });
      setNotice({ tone: "ok", text: "Details saved." });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the details.");
    } finally {
      setBusy(null);
    }
  }

  async function resetPassword() {
    if (!customer || busy) return;
    if (!window.confirm(`Reset ${customer.name}'s password? They will be signed out everywhere.`)) return;
    setBusy("reset");
    setTempPassword("");
    try {
      const res = await requestJson<{ temporaryPassword: string }>(`${customerUrl}/reset-password`, { method: "POST" });
      setTempPassword(res.temporaryPassword);
    } catch (err) {
      setNotice({ tone: "warn", text: err instanceof Error ? err.message : "Could not reset the password." });
    } finally {
      setBusy(null);
    }
  }

  async function toggleBlock() {
    if (!customer) return;
    const blocking = !customer.blocked;
    setBusy("block");
    try {
      await update({ blocked: blocking, ...(blocking && reason.trim() ? { blockedReason: reason.trim() } : {}) });
      setReason("");
      setNotice({ tone: "ok", text: `${customer.name} is now ${blocking ? "blocked" : "unblocked"}.` });
    } catch (err) {
      setNotice({ tone: "warn", text: err instanceof Error ? err.message : "Could not update the customer." });
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("delete");
    try {
      await requestJson<{ ok: true }>(customerUrl, { method: "DELETE" });
      router.push("/admin/users");
    } catch (err) {
      setConfirmDelete(false);
      setNotice({ tone: "warn", text: err instanceof Error ? err.message : "Could not delete the customer." });
      setBusy(null);
    }
  }

  if (isLoading && !customer) {
    return (
      <>
        <Topbar title="Customer" subtitle="Loading…" />
        <div className="container" />
      </>
    );
  }

  if (!customer) {
    const notFound = loadError instanceof ApiError && loadError.status === 404;
    return (
      <>
        <Topbar
          title={notFound ? "Customer not found" : "Could not load customer"}
          subtitle={notFound ? "This customer does not exist or was deleted" : (loadError as Error | undefined)?.message ?? ""}
        />
        <div className="container">
          <Link href="/admin/users" className="btn btn-secondary">← Back to users</Link>
        </div>
      </>
    );
  }

  const info: [string, string][] = [
    ["Customer ID", customer.id],
    ["Mobile (login)", customer.mobile],
    ["Home address", customer.homeAddress || "—"],
    ["Vehicles", String(customer.vehicleCount)],
    ["Joined", formatDate(customer.createdAt.slice(0, 10))],
  ];

  return (
    <>
      <Topbar title={customer.name} subtitle="Edit details, block or delete this customer" />
      <div className="container max-w-3xl space-y-5">
        <Link href="/admin/users" className="btn btn-secondary">← Back to users</Link>

        {notice && (
          <div
            role="status"
            className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-semibold ${notice.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss" className="font-black opacity-60 hover:opacity-100">
              ×
            </button>
          </div>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-5" aria-labelledby="details-heading">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="details-heading" className="text-lg font-bold text-slate-900">Details</h2>
            <Badge tone={customer.blocked ? "red" : "green"}>{customer.blocked ? "Blocked" : "Active"}</Badge>
          </div>

          <dl className="mb-5 grid gap-4 sm:grid-cols-2">
            {info.map(([label, value]) => (
              <div key={label}>
                <dt className="muted text-xs">{label}</dt>
                <dd className="mt-1 break-all text-sm font-bold text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>

          <form
            key={`${customer.name}-${customer.email ?? ""}`}
            onSubmit={save}
            noValidate
            className="grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2"
          >
            <label className="block space-y-2">
              <span className="text-sm font-bold text-slate-700">Name</span>
              <input name="name" maxLength={100} required className="input" defaultValue={customer.name} />
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-bold text-slate-700">Email (optional)</span>
              <input name="email" type="email" className="input" defaultValue={customer.email ?? ""} placeholder="name@example.com" />
            </label>
            <p className="muted text-xs sm:col-span-2">
              The mobile number is this customer&apos;s login, so it cannot be changed here.
            </p>
            {error && (
              <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 sm:col-span-2">{error}</p>
            )}
            <div className="sm:col-span-2">
              <Button type="submit" disabled={busy !== null}>{busy === "save" ? "Saving…" : "Save changes"}</Button>
            </div>
          </form>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5" aria-labelledby="vehicles-heading">
          <h2 id="vehicles-heading" className="text-lg font-bold text-slate-900">Vehicles</h2>
          {customer.vehicles.length === 0 ? (
            <p className="muted mt-3 text-sm">No vehicles added yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {customer.vehicles.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div>
                    <p className="font-bold text-slate-900">{v.brand} {v.model}{v.year ? ` (${v.year})` : ""}</p>
                    <p className="muted text-xs">{v.type} · Last service {v.lastService ? formatDate(v.lastService.slice(0, 10)) : "—"}</p>
                  </div>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-700">{v.registrationNo}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5" aria-labelledby="manage-heading">
          <h2 id="manage-heading" className="text-lg font-bold text-slate-900">Manage</h2>
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900">Reset password</p>
                <p className="muted mt-1 text-xs">
                  For customers who have no email on their account. Tell them the new password on the phone; they can change it from their profile.
                </p>
                {tempPassword && (
                  <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800">
                    New password for {customer.mobile}: <span className="select-all font-mono text-base">{tempPassword}</span>
                    <span className="mt-1 block text-xs font-semibold">Shown only once.</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={resetPassword}
                disabled={busy !== null}
                className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy === "reset" ? "Resetting…" : "Reset password"}
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900">{customer.blocked ? "Unblock customer" : "Block customer"}</p>
                <p className="muted mt-1 text-xs">
                  {customer.blocked
                    ? `Blocked${customer.blockedAt ? ` on ${formatDate(customer.blockedAt.slice(0, 10))}` : ""}${customer.blockedReason ? `: ${customer.blockedReason}` : ""}. Unblocking lets them sign in again.`
                    : "A blocked customer is signed out and cannot sign in until you unblock them."}
                </p>
                {!customer.blocked && (
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={200}
                    placeholder="Reason (optional)"
                    aria-label="Reason for blocking (optional)"
                    className="input mt-3 max-w-sm"
                  />
                )}
              </div>
              <button
                type="button"
                onClick={toggleBlock}
                disabled={busy !== null}
                className={`rounded-lg px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 ${customer.blocked ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"}`}
              >
                {customer.blocked ? "Unblock customer" : "Block customer"}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-red-700">Delete customer</p>
                <p className="muted mt-1 text-xs">
                  {customer.blocked
                    ? "Removes this customer and their login. Past orders keep the name and mobile they were placed with. This cannot be undone."
                    : "Block this customer first, then you can delete them."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                disabled={!customer.blocked || busy !== null}
                className="rounded-lg border border-red-200 px-4 py-2.5 text-sm font-bold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Delete
              </button>
            </div>
          </div>
        </section>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div role="dialog" aria-modal="true" aria-label="Delete confirmation" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Delete customer</h3>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to delete <strong className="text-slate-900">{customer.name}</strong>? Their login will be removed. This cannot be undone.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button type="button" onClick={() => setConfirmDelete(false)} disabled={busy === "delete"} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Cancel
              </button>
              <button type="button" onClick={remove} disabled={busy === "delete"} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60">
                {busy === "delete" ? "Deleting…" : "Delete customer"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}