"use client";

import { useEffect, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import Button from "../ui/Button";
import { vehicleLabel, vehiclesOverlap, type RateItem, type RateVehicle } from "../../lib/ownerRates";
import { useBackHandler } from "@/lib/native/backStack";

type Props = {
  /** What kind of rate this is, for the heading. */
  title: string;
  /** The rate being edited, or null when adding a new one. */
  initial: RateItem | null;
  /** Name to start with when adding from a suggestion. */
  presetName?: string;
  suggestions: string[];
  /** Other rates in the same list, to stop two rates covering the same work and vehicle. */
  existing: RateItem[];
  /** Saves the rate on the server. Throws with a readable message when it fails; the form then stays open and shows it. */
  onSave: (rate: RateItem) => Promise<unknown>;
  onClose: () => void;
};

const VEHICLES: RateVehicle[] = ["Car", "Bike", "Both"];

/** A modal to add one rate or edit a saved one: name, vehicle type, price and note. */
export default function RateForm({ title, initial, presetName = "", suggestions, existing, onSave, onClose }: Props) {
  const [name, setName] = useState(initial?.name ?? presetName);
  const [vehicle, setVehicle] = useState<RateVehicle>(initial?.vehicle ?? "Car");
  const [price, setPrice] = useState(initial ? String(initial.price) : "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [errors, setErrors] = useState<{ name?: string; price?: string }>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  // Save chal rahi ho to modal band nahi hota, taaki response ka error dikhaya ja sake.
  const close = () => {
    if (!saving) onClose();
  };

  // Back button handler for mobile native apps
  useBackHandler(true, close);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saving, onClose]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return; // double click par do baar save nahi

    const trimmed = name.trim();
    const next: typeof errors = {};
    if (!trimmed) next.name = "Enter a name.";
    else if (trimmed.length > 60) next.name = "Use 60 characters or fewer.";
    else if (existing.some((r) => r.id !== initial?.id && r.name.toLowerCase() === trimmed.toLowerCase() && vehiclesOverlap(r.vehicle, vehicle))) {
      next.name = "You already have this rate for that vehicle type. Edit it instead.";
    }
    if (price === "") next.price = "Enter a price (0 for free).";
    else if (!Number.isInteger(Number(price))) next.price = "Enter the price in whole rupees.";
    setErrors(next);
    setFormError("");
    if (next.name || next.price) return;

    setSaving(true);
    try {
      await onSave({ id: initial?.id ?? Math.random().toString(36).slice(2, 10), name: trimmed, vehicle, price: Number(price), note: note.trim() || undefined });
    } catch (err) {
      // Server ka error (jaise duplicate rate) form ke andar dikhao, modal khula rahe.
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
            <span id="vehicle-label" className="text-sm font-bold text-slate-700">Vehicle type</span>
            <div role="radiogroup" aria-labelledby="vehicle-label" className="grid gap-2 sm:grid-cols-3">
              {VEHICLES.map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={vehicle === v}
                  onClick={() => { setVehicle(v); setErrors({ ...errors, name: undefined }); setFormError(""); }}
                  className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition ${vehicle === v ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
                >
                  {v === "Car" ? "🚗 " : v === "Bike" ? "🏍️ " : ""}{vehicleLabel[v]}
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-2">
            <span className="text-sm font-bold text-slate-700">Price (₹)</span>
            <input maxLength={12} value={price} onChange={(e) => { setPrice(e.target.value.replace(/\D/g, "").slice(0, 7)); setErrors({ ...errors, price: undefined }); setFormError(""); }} className="input" inputMode="numeric" aria-invalid={!!errors.price} placeholder="799" />
            {errors.price && <span role="alert" className="block text-xs font-semibold text-rose-600">{errors.price}</span>}
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-bold text-slate-700">Note (optional)</span>
            {/* Server 200 characters tak leta hai */}
            <input maxLength={200} value={note} onChange={(e) => { setNote(e.target.value); setFormError(""); }} className="input" placeholder="e.g. Includes filter and 3.5 L engine oil" />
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