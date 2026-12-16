"use client";

import {
  CATEGORY_INFO,
  OTHER_SUBTYPE,
  VEHICLE_CATEGORIES,
  type VehicleCategory,
} from "../../lib/vehicleCategories";

type Props = {
  category: VehicleCategory | "";
  subType: string;
  onChange: (next: { category: VehicleCategory | ""; subType: string }) => void;
};

/**
 * Pehle category (kaun si gaadi, saaf paribhasha ke saath), phir uska sub-type.
 * `subType` hamesha final text hota hai; "Other" chunne par customer apna likhta hai.
 */
export default function VehicleTypeFields({ category, subType, onChange }: Props) {
  const info = category ? CATEGORY_INFO[category] : null;
  const known = info ? info.subTypes.includes(subType) : false;
  const otherSelected = !!info && !known && subType !== "";
  const selectValue = known ? subType : otherSelected ? OTHER_SUBTYPE : "";

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1 block text-xs font-bold text-slate-700">
          Vehicle category <span className="text-red-500">*</span>
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Vehicle category">
          {VEHICLE_CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={category === c}
              onClick={() => onChange({ category: c, subType: "" })}
              className={`min-h-14 rounded-xl border px-3 py-2 text-left text-sm font-bold transition ${
                category === c ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span className="block">
                {CATEGORY_INFO[c].emoji} {CATEGORY_INFO[c].label}
              </span>
              <span className="block text-xs font-medium text-slate-500">{CATEGORY_INFO[c].wheels}</span>
            </button>
          ))}
        </div>
        {info && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{info.summary}</p>}
      </div>

      {info && (
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700" htmlFor="vehicle-subtype">
            Type <span className="text-red-500">*</span>
          </label>
          <select
            id="vehicle-subtype"
            required
            value={selectValue}
            onChange={(e) => onChange({ category: category as VehicleCategory, subType: e.target.value === OTHER_SUBTYPE ? OTHER_SUBTYPE : e.target.value })}
            className="input min-h-12 w-full text-base"
          >
            <option value="">Select type</option>
            {info.subTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            <option value={OTHER_SUBTYPE}>Other</option>
          </select>

          {(selectValue === OTHER_SUBTYPE) && (
            <input
              aria-label="Your vehicle type"
              maxLength={40}
              placeholder="Type your vehicle type"
              value={subType === OTHER_SUBTYPE ? "" : subType}
              onChange={(e) => onChange({ category: category as VehicleCategory, subType: e.target.value || OTHER_SUBTYPE })}
              className="input mt-2 min-h-12 w-full text-base"
            />
          )}
        </div>
      )}
    </div>
  );
}
