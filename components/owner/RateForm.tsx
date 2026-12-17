"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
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

// 16px stops iPhone from zooming in when an input is focused.
const noZoom = { fontSize: 16 };

/** A modal to add a rate (a price for each vehicle category) or edit one saved rate. */
export default function RateForm({ title, initial, presetName = "", suggestions, existing, onAdd, onSave, onClose }: Props) {
  const [name, setName] = useState(initial?.name ?? presetName);
  // Add: har category ka price. Edit: sirf us rate ki category.
  const [prices, setPrices] = useState<Partial<Record<RateVehicle, string>>>(initial ? { [initial.vehicle]: String(initial.price) } : {});
  const [note, setNote] = useState(initial?.note ?? "");
  const [errors, setErrors] = useState<{ name?: string; prices?: string }>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const pricesRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    // Stop the page behind from scrolling.
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Auto focus only with a mouse, so phones don't open the keyboard at once.
    if (window.matchMedia("(pointer: fine)").matches) nameRef.current?.focus();
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const ticked = VEHICLE_CATEGORIES.filter((c) => prices[c] !== undefined);

  const toggle = (c: RateVehicle) => {
    setPrices((p) => {
      const next = { ...p };
      if (next[c] === undefined) next[c] = "";
      else delete next[c];
      return next;
    });
    setErrors({});
    setFormError("");
  };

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
    if (next.name || next.prices) {
      // Bring the first problem into view.
      if (next.name) nameRef.current?.focus();
      else pricesRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
      return;
    }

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
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rate-form-title"
        className={`flex max-h-[calc(100dvh-var(--sat,0px)-0.5rem)] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl ${initial ? "sm:max-w-lg" : "sm:max-w-2xl"}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 id="rate-form-title" className="text-lg font-black text-slate-900 sm:text-xl">{initial ? "Edit rate" : "Add rate"}</h2>
            <p className="break-words text-sm text-slate-500">{title}</p>
          </div>
          <button type="button" onClick={close} disabled={saving} aria-label="Close" className="grid size-11 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
            <label className="block space-y-2">
              <span className="text-sm font-bold text-slate-700">Name</span>
              <input ref={nameRef} value={name} list="rate-names" style={noZoom} onChange={(e) => { setName(e.target.value); setErrors({ ...errors, name: undefined }); setFormError(""); }} className="input min-h-12" aria-invalid={!!errors.name} placeholder="e.g. Oil Change" />
              <datalist id="rate-names">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
              {errors.name && <span role="alert" className="block text-xs font-semibold text-rose-600">{errors.name}</span>}
            </label>

            <div ref={pricesRef} className="space-y-2">
              <span className="text-sm font-bold text-slate-700">{initial ? "Vehicle category" : "Price for each vehicle category"}</span>
              {!initial && <p className="text-xs text-slate-500">Tick every category you service and enter its price.</p>}

              <div className={`grid items-start gap-2 ${initial ? "" : "sm:grid-cols-2"}`}>
                {(initial ? [initial.vehicle] : VEHICLE_CATEGORIES).map((c) => {
                  const on = prices[c] !== undefined;
                  const info = CATEGORY_INFO[c];
                  return (
                    <div key={c} className={`min-w-0 rounded-xl border p-3 ${on ? "border-orange-300 bg-orange-50/50" : "border-slate-200"}`}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        disabled={!!initial}
                        onClick={() => toggle(c)}
                        className="flex min-h-11 w-full items-center gap-3 text-left"
                      >
                        <span className={`grid size-5 shrink-0 place-items-center rounded border text-xs font-black ${on ? "border-orange-500 bg-orange-500 text-white" : "border-slate-300"}`}>{on ? "✓" : ""}</span>
                        <span className="min-w-0">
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
                          style={noZoom}
                          value={prices[c] ?? ""}
                          onChange={(e) => { setPrices((p) => ({ ...p, [c]: e.target.value.replace(/\D/g, "").slice(0, 7) })); setErrors({ ...errors, prices: undefined }); setFormError(""); }}
                          className="input mt-2 min-h-11"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              {errors.prices && <span role="alert" className="block text-xs font-semibold text-rose-600">{errors.prices}</span>}
            </div>

            <label className="block space-y-2">
              <span className="text-sm font-bold text-slate-700">Note (optional)</span>
              {/* Server 200 characters tak leta hai */}
              <input maxLength={200} value={note} style={noZoom} onChange={(e) => { setNote(e.target.value); setFormError(""); }} className="input min-h-12" placeholder="e.g. Includes filter and engine oil" />
            </label>
          </div>

          <div className="border-t border-slate-200 px-4 pt-3 pb-[max(0.75rem,var(--sab,0px))] sm:px-6">
            {formError && (
              <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{formError}</p>
            )}
            <div className="flex gap-2 sm:justify-end">
              <button type="button" onClick={close} disabled={saving} className="min-h-12 flex-1 rounded-lg border border-slate-300 px-5 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 sm:flex-none">Cancel</button>
              <Button type="submit" loading={saving} className="min-h-12 flex-1 sm:flex-none">{initial ? "Save changes" : "Add rate"}</Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}