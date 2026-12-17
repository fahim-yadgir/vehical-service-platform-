"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Pencil, Plus, Trash2 } from "lucide-react";
import Topbar from "../../../components/navbar/Topbar";
import Badge from "../../../components/ui/Badge";
import RateForm from "../../../components/owner/RateForm";
import CenterCharges, { type ChargeRow } from "../../../components/customer/CenterCharges";
import { useOwnerSubscription } from "../../../lib/ownerTenant";
import { CATEGORY_INFO, VEHICLE_CATEGORIES, type VehicleCategory } from "../../../lib/vehicleCategories";
import { serviceOptions } from "../../../lib/serviceCenters";
import { useLiveCenters } from "../../../lib/liveCenters";
import {
  emptyRates,
  facilitySuggestions,
  rateAppliesTo,
  rateLabel,
  useOwnerRates,
  vehicleLabel,
  type NewRates,
  type RateGroup,
  type RateItem,
} from "../../../lib/ownerRates";

type Editing = { group: RateGroup; rate: RateItem | null; presetName?: string };

const copy: Record<RateGroup, { title: string; hint: string; empty: string; add: string; suggestions: string[] }> = {
  services: {
    title: "Service rates",
    hint: "Fixed price for each service, separately for each vehicle category. Customers see these on your service centre page.",
    empty: "No service rates yet. Add your first one or pick from the suggestions.",
    add: "Add service rate",
    suggestions: serviceOptions,
  },
  facilities: {
    title: "Facility & extra rates",
    hint: "Charges for pickup & drop, inspection, towing and other extras. Enter 0 for free.",
    empty: "No facility rates yet. Add your first one or pick from the suggestions.",
    add: "Add facility rate",
    suggestions: facilitySuggestions,
  },
};

const vehicleTone: Record<VehicleCategory, "blue" | "yellow" | "green" | "gray" | "red"> = {
  Bike: "yellow",
  Auto: "green",
  Car: "blue",
  Pickup: "gray",
  Truck: "red",
  Bus: "gray",
};

export default function MyRates() {
  const sub = useOwnerSubscription();
  const tenant = sub?.tenant;
  const { rates, loaded, error: loadError, addRates, saveRate, removeRate, mutate } = useOwnerRates(tenant?.id);
  const data = rates ?? emptyRates;

  const [editing, setEditing] = useState<Editing | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pickedKind, setPickedKind] = useState<VehicleCategory | null>(null);
  const [deleting, setDeleting] = useState(false);

  // State for rate delete confirmation popup
  const [rateToDelete, setRateToDelete] = useState<{ group: RateGroup; rate: RateItem } | null>(null);

  // Errors yahan nahi pakde jaate: agar save fail ho to ye throw karta hai aur RateForm use form ke andar dikhata hai.
  async function handleAddRates(group: RateGroup, input: NewRates) {
    await addRates(group, input);
    setEditing(null);
    setNotice(`${input.name} added for ${input.prices.map((p) => CATEGORY_INFO[p.vehicle].label).join(", ")}.`);
  }

  async function handleSaveRate(rate: RateItem) {
    const saved = await saveRate(rate);
    setEditing(null);
    setNotice(`${saved.name} (${vehicleLabel(saved.vehicle)}) updated.`);
  }

  async function confirmDeleteRate() {
    if (!rateToDelete || deleting) return;
    const { rate } = rateToDelete;
    setDeleting(true);
    setErrorMsg(null);
    try {
      await removeRate(rate.id);
      setNotice(`${rate.name} (${vehicleLabel(rate.vehicle)}) deleted.`);
      setRateToDelete(null);
    } catch (err) {
      setRateToDelete(null);
      setErrorMsg(err instanceof Error ? err.message : "Could not delete rate.");
    } finally {
      setDeleting(false);
    }
  }

  const centerId = tenant?.id ?? "";
  const { centers: liveCenters } = useLiveCenters();
  const onCustomerList = liveCenters.some((c) => c.id === centerId);

  // Preview me wahi categories jinke rate owner ne daale hain (koi nahi to saari).
  const rateKinds = VEHICLE_CATEGORIES.filter((k) => [...data.services, ...data.facilities].some((r) => r.vehicle === k));
  const previewKinds = rateKinds.length ? rateKinds : VEHICLE_CATEGORIES;
  const previewKind = pickedKind && previewKinds.includes(pickedKind) ? pickedKind : previewKinds[0];

  /** Rows exactly as the customer page lists them for the chosen vehicle category. */
  const preview = (group: RateGroup): ChargeRow[] =>
    data[group]
      .filter((r) => rateAppliesTo(r, previewKind))
      .map((r) => ({ name: r.name, note: r.note, price: rateLabel(r.price) }));

  const section = (group: RateGroup) => {
    const c = copy[group];
    // Naam ke hisaab se saath, phir category ke kram me.
    const list = [...data[group]].sort(
      (x, y) => x.name.localeCompare(y.name) || VEHICLE_CATEGORIES.indexOf(x.vehicle) - VEHICLE_CATEGORIES.indexOf(y.vehicle),
    );
    const used = new Set(list.map((r) => r.name.toLowerCase()));
    const suggestions = c.suggestions.filter((s) => !used.has(s.toLowerCase()));
    return (
      <section className="card max-w-3xl space-y-4 p-6" aria-labelledby={`${group}-heading`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id={`${group}-heading`} className="text-lg font-black text-slate-900">
              {c.title}
            </h2>
            <p className="mt-1 text-sm text-slate-500">{c.hint}</p>
          </div>
          <button
            type="button"
            disabled={!loaded}
            onClick={() => {
              setErrorMsg(null);
              setEditing({ group, rate: null });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-sm font-bold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus size={16} /> {c.add}
          </button>
        </div>

        {!loaded ? (
          <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
            {loadError ? "Rates are not available right now." : "Loading rates…"}
          </p>
        ) : list.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">{c.empty}</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
            {list.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-bold text-slate-900">
                    {r.name} <Badge tone={vehicleTone[r.vehicle]}>{vehicleLabel(r.vehicle)}</Badge>
                  </p>
                  {r.note && <p className="mt-0.5 text-xs text-slate-500">{r.note}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <b className="mr-2 text-slate-900">{rateLabel(r.price)}</b>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setEditing({ group, rate: r });
                    }}
                    aria-label={`Edit ${r.name}, ${vehicleLabel(r.vehicle)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil size={14} /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setRateToDelete({ group, rate: r });
                    }}
                    aria-label={`Delete ${r.name}, ${vehicleLabel(r.vehicle)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {loaded && suggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">quick add:</span>
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setEditing({ group, rate: null, presetName: s });
                }}
                className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                + {s}
              </button>
            ))}
          </div>
        )}
      </section>
    );
  };

  // Load fail hua (data aaya hi nahi): "Try again" do. Delete jaise action ka error: dismiss karne wala banner.
  const loadFailed = !loaded && !!loadError;
  const activeError = errorMsg ?? (loadError && !rates ? loadError : null);

  return (
    <>
      <Topbar title="My Rates" subtitle="Fix the rates customers see for your services and facilities" />
      <div className="container space-y-5">
        {activeError && (
          <div
            role="alert"
            className="flex max-w-3xl flex-wrap items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800"
          >
            <span className="flex items-center gap-2">
              <AlertCircle size={18} /> {activeError}
            </span>
            {loadFailed && !errorMsg ? (
              <button
                type="button"
                onClick={() => mutate()}
                className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-bold hover:bg-red-100"
              >
                Try again
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                aria-label="Dismiss error"
                className="font-black opacity-60 hover:opacity-100"
              >
                ×
              </button>
            )}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="flex max-w-3xl flex-wrap items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800"
          >
            <span className="flex flex-wrap items-center gap-2">
              <CheckCircle2 size={18} /> {notice}
              {onCustomerList && (
                <Link href={`/customer/serviceCenters/${centerId}`} className="underline">
                  See how customers view it
                </Link>
              )}
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss"
              className="font-black opacity-60 hover:opacity-100"
            >
              ×
            </button>
          </div>
        )}

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="space-y-5">
            {section("services")}
            {section("facilities")}
            <p className="max-w-3xl text-xs text-slate-500">
              Prices include GST. If you add no rates, customers see the standard starting prices.
            </p>
          </div>

          <aside className="card p-6 xl:sticky xl:top-6" aria-labelledby="preview-heading">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 id="preview-heading" className="text-lg font-black text-slate-900">
                Customer preview
              </h2>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                Live
              </span>
            </div>
            <p className="mb-4 text-sm text-slate-500">
              This is how customers see your rates on your service centre page.
            </p>
            <h3 className="mb-4 text-xl font-black tracking-tight">Charges</h3>
            <CenterCharges
              stacked
              kind={previewKind}
              kinds={previewKinds}
              onKindChange={setPickedKind}
              services={preview("services")}
              facilities={preview("facilities")}
              servicesEmpty={
                data.services.length
                  ? `No ${CATEGORY_INFO[previewKind].label.toLowerCase()} service rates yet.`
                  : "No service rates yet. Customers see standard starting prices."
              }
              facilitiesEmpty={
                data.facilities.length
                  ? `No ${CATEGORY_INFO[previewKind].label.toLowerCase()} facility rates yet.`
                  : "No facility rates yet. Customers see standard starting prices."
              }
            />
          </aside>
        </div>
      </div>

      {editing && (
        <RateForm
          title={copy[editing.group].title}
          initial={editing.rate}
          presetName={editing.presetName}
          suggestions={copy[editing.group].suggestions}
          existing={data[editing.group]}
          onAdd={(input) => handleAddRates(editing.group, input)}
          onSave={handleSaveRate}
          onClose={() => setEditing(null)}
        />
      )}

      {/* Custom Delete Rate Confirmation Modal */}
      {rateToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Delete rate confirmation"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-slate-900">Delete rate</h3>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to delete <strong className="text-slate-900">{rateToDelete.rate.name}</strong>?
              Customers will no longer see this rate.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setRateToDelete(null)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteRate}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? "Deleting…" : "Delete rate"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}