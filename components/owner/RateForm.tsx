"use client";

import { useEffect, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import Button from "../ui/Button";
import { vehicleLabel, type NewRates, type RateItem, type RateVehicle } from "../../lib/ownerRates";
import { CATEGORY_INFO, VEHICLE_CATEGORIES } from "../../lib/vehicleCategories";
import { useBackHandler } from "@/lib/native/backStack";

type Props = {
  /** What kind of rate this is, for the heading. */
  title: string;
  /** The rate being edited (one name + one category), or null when adding new ones. */
  initial: RateItem | null;
  /** Name to start with when adding from a suggestion. */
  presetName?: string;
  suggestions: string[];
  /** Other rates in the same list, to stop the same work being added twice for a category. */
  existing: RateItem[];
  /** Adds a new service with a price for each ticked category. Throws a readable message on failure. */
  onAdd: (input: NewRates) => Promise<unknown>;
  /** Saves changes to one existing rate. Throws a readable message on failure. */
  onSave: (rate: RateItem) => Promise<unknown>;
  onClose: () => void;
};

const validPrice = (value: string) => value !== "" && Number.isInteger(Number(value));

/** A modal to add a rate (a price for each vehicle category) or edit one saved rate. */
export default function RateForm({ title, initial, presetName = "", suggestions, existing, onAdd, onSave, onClose }: Props) {
  const [name, setName] = useState(initial?.name ?? presetName);
  // Add: har category ka price. Edit: sirf us rate ki category.
  const [prices, setPrices] = useState<Partial<Record<RateVehicle, string>>>(initial ? { [initial.vehicle]: String(initial.price) } : {});
  const [note, setNote] = useState(initial?.note ?? "");
  const [errors, setErrors] = useState<{ name?: string; prices?: string }>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const close = () => {
    if (!saving) onClose();
  };

  useBackHandler(true, close);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saving, onClose]);

  const ticked = VEHICLE_CATEGORIES.filter((c) => prices[c] !== undefined);

  const toggle = (c: RateVehicle) =>
    setPrices((p) => {
      const next = { ...p };
      if (next[c] === undefined) next[c] = "";
      else delete next[c];
      return next;
    });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const trimmed = name.trim();
    const next: typeof errors = {};
    if (!trimmed) next.name = "Enter a name.";
    else if (trimmed.length > 60) next.name = "Use 60 characters or fewer.";
    else {
      const clash = ticked.find((c) =>
        existing.some((r) => r.id !== initial?.id && r.name.toLowerCase() === trimmed.toLowerCase() && r.vehicle === c),
      );
      if (clash) next.name = `You already have this rate for ${vehicleLabel(clash)}. Edit it instead.`;
    }
    if (ticked.length === 0) next.prices = "Tick at least one vehicle category.";
    else if (ticked.some((c) => !validPrice(prices[c] ?? ""))) next.prices = "Enter a price in whole rupees for every ticked category (0 for free).";
    setErrors(next);
    setFormError("");
    if (next.name || next.prices) return;

    setSaving(true);
    try {
      if (initial) {
        const only = ticked[0];
        await onSave({ id: initial.id, name: trimmed, vehicle: only, price: Number(prices[only]), note: note.trim() || undefined });
      } else {
        await onAdd({
          name: trimmed,
          note: note.trim() || undefined,
          prices: ticked.map((vehicle) => ({ vehicle, price: Number(prices[vehicle]) })),
        });
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save the rate. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="overlay-safe fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-labelledby="rate-form-title" className="my-8 w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2 id="rate-form-title" className="text-xl font-black text-slate-900">{initial ? "Edit rate" : "Add rate"}</h2>
            <p className="mt-1 text-sm text-slate-500">{title}</p>
          </div>
          <button type="button" onClick={close} disabled={saving} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={18} /></button>
        </div>

        <form onSubmit={submit} noValidate className="space-y-5">
          <label className="block space-y-2">
            <span className="text-sm font-bold text-slate-700">Name</span>
            <input value={name} list="rate-names" autoFocus onChange={(e) => { setName(e.target.value); setErrors({ ...errors, name: undefined }); setFormError(""); }} className="input" aria-invalid={!!errors.name} placeholder="e.g. Oil Change" />
            <datalist id="rate-names">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
            {errors.name && <span role="alert" className="block text-xs font-semibold text-rose-600">{errors.name}</span>}
          </label>

          <div className="space-y-2">
            <span className="text-sm font-bold text-slate-700">{initial ? "Vehicle category" : "Price for each vehicle category"}</span>
            {!initial && <p className="text-xs text-slate-500">Tick every category you service and enter its price.</p>}

            <div className="space-y-2">
              {(initial ? [initial.vehicle] : VEHICLE_CATEGORIES).map((c) => {
                const on = prices[c] !== undefined;
                const info = CATEGORY_INFO[c];
                return (
                  <div key={c} className={`rounded-xl border p-3 ${on ? "border-orange-300 bg-orange-50/50" : "border-slate-200"}`}>
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        disabled={!!initial}
                        onClick={() => { toggle(c); setErrors({ ...errors, prices: undefined, name: undefined }); setFormError(""); }}
                        className="flex min-h-11 flex-1 items-center gap-3 text-left"
                      >
                        <span className={`grid size-5 place-items-center rounded border text-xs font-black ${on ? "border-orange-500 bg-orange-500 text-white" : "border-slate-300"}`}>{on ? "✓" : ""}</span>
                        <span>
                          <span className="block text-sm font-bold text-slate-900">{info.emoji} {vehicleLabel(c)}</span>
                          <span className="block text-xs text-slate-500">{info.summary}</span>
                        </span>
                      </button>
                      {on && (
                        <input
                          aria-label={`Price for ${info.label} in rupees`}
                          inputMode="numeric"
                          maxLength={7}
                          placeholder="₹ price"
                          value={prices[c] ?? ""}
                          onChange={(e) => { setPrices((p) => ({ ...p, [c]: e.target.value.replace(/\D/g, "").slice(0, 7) })); setErrors({ ...errors, prices: undefined }); setFormError(""); }}
                          className="input min-h-11 w-28 shrink-0"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {errors.prices && <span role="alert" className="block text-xs font-semibold text-rose-600">{errors.prices}</span>}
          </div>

          <label className="block space-y-2">
            <span className="text-sm font-bold text-slate-700">Note (optional)</span>
            {/* Server 200 characters tak leta hai */}
            <input maxLength={200} value={note} onChange={(e) => { setNote(e.target.value); setFormError(""); }} className="input" placeholder="e.g. Includes filter and engine oil" />
          </label>

          {formError && (
            <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{formError}</p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" loading={saving}>{initial ? "Save changes" : "Add rate"}</Button>
            <button type="button" onClick={close} disabled={saving} className="rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}