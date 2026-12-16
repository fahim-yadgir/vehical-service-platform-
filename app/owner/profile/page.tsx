"use client";

import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { useRouter } from "next/navigation";
import Topbar from "../../../components/navbar/Topbar";
import Button from "../../../components/ui/Button";
import ChangePasswordCard from "../../../components/auth/ChangePasswordCard";
import LocationPicker, { type PickedLocation } from "../../../components/map/LocationPicker";
import { CheckCircle2, LogOut } from "lucide-react";
import { clearOwnerTenantId } from "../../../lib/ownerTenant";
import { signOut } from "../../../lib/auth";
import { emptyProfile, ProfileError, useOwnerProfile, type OwnerProfile } from "../../../lib/ownerProfile";
import { isEmail, isGst, isPincode } from "../../../lib/validators";

type Errors = Partial<Record<keyof OwnerProfile | "form", string>>;

export default function OwnerProfilePage() {
  const router = useRouter();
  const { profile, loaded, error: loadError, reload, save } = useOwnerProfile();

  const [form, setForm] = useState<OwnerProfile>(emptyProfile);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [saved, setSaved] = useState(false);

  // Form sirf pehli baar server ke data se bharo. Warna background refresh aapka type kiya hua mita deta.
  const filled = useRef(false);
  useEffect(() => {
    if (!profile || filled.current) return;
    filled.current = true;
    setForm({
      email: profile.email,
      gstin: profile.gstin,
      address: profile.address,
      city: profile.city,
      state: profile.state,
      pincode: profile.pincode,
      lat: profile.lat,
      lng: profile.lng,
    });
  }, [profile]);

  const set = (field: keyof OwnerProfile, value: string) => {
    const clean =
      field === "gstin"
        ? value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15)
        : field === "pincode"
          ? value.replace(/\D/g, "").slice(0, 6)
          : value;
    setForm((prev) => ({ ...prev, [field]: clean }));
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));
    setSaved(false);
  };

 const setLocation = (loc: PickedLocation) => {
  if (!loaded) return;
  const isResolving = !loc.address || loc.address === "Finding address...";
  const cleanPincode = loc.pincode ? loc.pincode.replace(/\D/g, "").slice(0, 6) : "";

  setForm((f) => ({
    ...f,
    lat: loc.lat,
    lng: loc.lng,
    address: isResolving ? f.address : loc.address,
    city: isResolving ? f.city : (loc.city ?? ""),
    state: isResolving ? f.state : (loc.state ?? ""),
    pincode: isResolving ? f.pincode : cleanPincode,
  }));
  setErrors((prev) => ({ ...prev, lat: undefined, form: undefined }));
  setSaved(false);
};

  const submit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!loaded) return; // data load hone se pehle save nahi, warna khaali form asli data ko overwrite kar dega

    const next: Errors = {};
    if (form.gstin && !isGst(form.gstin)) next.gstin = "Enter a valid 15-character GST number, e.g. 27ABCDE1234F1Z5.";
    if (form.email.trim() && !isEmail(form.email)) next.email = "Enter a valid email address.";
    if (!form.address.trim()) next.address = "Enter the full address of your service centre.";
    if (!form.city.trim()) next.city = "Enter the city.";
    if (!form.state.trim()) next.state = "Enter the state.";
    if (!isPincode(form.pincode)) next.pincode = "Enter a valid 6-digit pincode.";
    if (form.lat === undefined || form.lng === undefined) {
      next.lat = "Pin your centre on the map. Customers cannot find you without it.";
    }
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    setSaved(false);
    try {
      await save(form);
      setSaved(true);
    } catch (err) {
      if (err instanceof ProfileError) {
        if (err.status === 409) {
          setErrors({ email: err.message });
        } else if (err.status === 400 && Object.keys(err.fieldErrors).length) {
          const fieldErrs: Errors = {};
          for (const [k, v] of Object.entries(err.fieldErrors)) {
            if (v?.[0]) fieldErrs[k as keyof OwnerProfile] = v[0];
          }
          setErrors({ ...fieldErrs, form: "Please check the highlighted fields." });
        } else {
          setErrors({ form: err.message });
        }
      } else {
        setErrors({ form: "Could not reach the server. Check your connection and try again." });
      }
    } finally {
      setSaving(false);
    }
  };

  const field = (
    key: keyof OwnerProfile,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <label className="block space-y-2">
      <span className="text-sm font-bold text-slate-700">{label}</span>
      <input
        value={String(form[key] ?? "")}
        onChange={(e) => set(key, e.target.value)}
        className="input"
        aria-invalid={!!errors[key]}
        disabled={!loaded}
        {...props}
      />
      {errors[key] && (
        <span role="alert" className="block text-xs font-semibold text-rose-600">
          {errors[key]}
        </span>
      )}
    </label>
  );

  const readOnly = (label: string, value: string) => (
    <label className="block space-y-2">
      <span className="text-sm font-bold text-slate-700">{label}</span>
      <input value={value} readOnly className="input cursor-not-allowed bg-slate-50 text-slate-500" />
    </label>
  );

  const logout = async () => {
    await signOut();
    clearOwnerTenantId();
    router.replace("/login");
  };

  const location: PickedLocation | null =
    form.lat !== undefined && form.lng !== undefined
      ? { lat: form.lat, lng: form.lng, address: form.address, city: form.city, state: form.state, pincode: form.pincode }
      : null;

  return (
    <>
      <Topbar title="Profile" subtitle="Your service centre details" />
      <div className="container space-y-5">
        {loadError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700"
          >
            <span>
              {loadError.status === 401
                ? loadError.message
                : "Could not load your profile. Your saved details are safe, try again."}
            </span>
            {loadError.status !== 401 && (
              <button type="button" onClick={() => reload()} className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-bold hover:bg-rose-100">
                Try again
              </button>
            )}
          </div>
        )}
        {loaded && profile && !profile.listed && (
          <div
            role="status"
            className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-800"
          >
            Complete your centre profile (address, pincode, and map location) so customers can find your service centre.
          </div>
        )}
        {saved && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800"
          >
            <CheckCircle2 size={18} /> Profile saved.
          </div>
        )}
        {errors.form && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
            {errors.form}
          </div>
        )}

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <form onSubmit={submit} noValidate className="card space-y-6 p-6">
            <section className="space-y-4">
              <h2 className="text-lg font-black text-slate-900">Business details</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {readOnly("Service centre name", profile?.centreName ?? "")}
                {readOnly("Owner name", profile?.ownerName ?? "")}
                {readOnly("Mobile number (login)", profile?.mobile ?? "")}
                {field("email", "Email", { type: "email", placeholder: "owner@example.com" })}
                <div className="sm:col-span-2">
                  {field("gstin", "GST number (GSTIN)", {
                    placeholder: "27ABCDE1234F1Z5",
                    autoCapitalize: "characters",
                    className: "input font-mono uppercase",
                  })}
                  <p className="mt-1 text-xs text-slate-500">Optional. It appears on your invoices when added.</p>
                </div>
              </div>
            </section>

            <section className="space-y-4">
              <h2 className="text-lg font-black text-slate-900">Address</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block space-y-2">
                    <span className="text-sm font-bold text-slate-700">Full address</span>
                    <textarea
                      value={form.address}
                      onChange={(e) => set("address", e.target.value)}
                      rows={3}
                      className="input"
                      aria-invalid={!!errors.address}
                      disabled={!loaded}
                      placeholder="Shop / building, street, area"
                    />
                    {errors.address && (
                      <span role="alert" className="block text-xs font-semibold text-rose-600">
                        {errors.address}
                      </span>
                    )}
                  </label>
                </div>
                {field("city", "City", { placeholder: "Pune" })}
                {field("state", "State")}
                {field("pincode", "Pincode", { inputMode: "numeric", placeholder: "411014" })}
              </div>
              <div className="space-y-2">
                <span className="text-sm font-bold text-slate-700">Pin your location on the map *</span>
                <LocationPicker value={location} onChange={setLocation} height={320} />
                {errors.lat && (
                  <span role="alert" className="block text-xs font-semibold text-rose-600">
                    {errors.lat}
                  </span>
                )}
              </div>
            </section>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={saving || !loaded}>
                {saving ? "Saving..." : "Save profile"}
              </Button>
            </div>
          </form>

          <div className="space-y-5 xl:sticky xl:top-24">
            <ChangePasswordCard />

            <div className="card flex items-center justify-between gap-4 p-5">
              <div>
                <h3 className="font-black text-slate-900">Log out</h3>
                <p className="text-sm text-slate-500">Sign out of this device.</p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-bold text-rose-600 hover:bg-rose-50"
              >
                <LogOut size={16} /> Logout
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}