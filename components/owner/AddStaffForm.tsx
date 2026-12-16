"use client";
import { useState, type FormEvent } from "react";
import Button from "../ui/Button";
import { isEmail, isMobile } from "../../lib/validators";

export type NewStaff = {
  name: string;
  mobile: string;
  email: string;
  role: "Manager" | "staff";
};

type Props = {
  /** Optional quick check. Asli check server karta hai (mobile poore system me ek hi baar). */
  existingMobiles?: string[];
  /** Server par save karta hai. Fail ho to message ke saath throw karta hai; form khula rehta hai aur wo message dikhata hai. */
  onCreate: (data: NewStaff) => Promise<unknown>;
  onCancel: () => void;
  roles?: NewStaff["role"][];
};

const roleLabel = {
  Manager: "Manager (workshop operations)",
  staff: "Staff / Driver (pickup & drop)",
};

export default function AddStaffForm({
  existingMobiles = [],
  onCreate,
  onCancel,
  roles = ["Manager", "staff"],
}: Props) {
  const [form, setForm] = useState<NewStaff>({
    name: "",
    mobile: "",
    email: "",
    role: roles[0],
  });
  const [errors, setErrors] = useState<Partial<Record<keyof NewStaff, string>>>(
    {},
  );
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const set = (field: keyof NewStaff, value: string) => {
    setForm({
      ...form,
      [field]:
        field === "mobile" ? value.replace(/\D/g, "").slice(0, 10) : value,
    });
    setErrors({ ...errors, [field]: undefined });
    setFormError("");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return; // double click par do baar nahi
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = "Enter the person's name.";
    if (!isMobile(form.mobile))
      next.mobile = "Enter a valid 10-digit mobile number.";
    else if (existingMobiles.includes(form.mobile))
      next.mobile = "This mobile number is already registered.";
    if (form.email.trim() && !isEmail(form.email))
      next.email = "Enter a valid email address.";
    setErrors(next);
    setFormError("");
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      await onCreate({ ...form, name: form.name.trim(), email: form.email.trim() });
    } catch (err) {
      // Server ka error (jaise mobile pehle se registered) form ke andar dikhao.
      setFormError(err instanceof Error ? err.message : "Could not add the team member. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const field = (
    key: "name" | "mobile" | "email",
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <label className="block space-y-2">
      <span className="text-sm font-bold text-slate-700">{label}</span>
      <input
        value={form[key]}
        onChange={(e) => set(key, e.target.value)}
        className="input"
        aria-invalid={!!errors[key]}
        {...props}
      />
      {errors[key] && (
        <span
          role="alert"
          className="block text-xs font-semibold text-rose-600"
        >
          {errors[key]}
        </span>
      )}
    </label>
  );

  return (
    <section
      className="mb-5 rounded-xl border border-slate-200 bg-white p-5"
      aria-labelledby="add-staff-heading"
    >
      <div className="mb-4">
        <h2 id="add-staff-heading" className="text-lg font-bold text-slate-900">
          {roles.length > 1 ? "Add manager or staff" : "Add staff"}
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          A temporary password is created for them. Send it on WhatsApp; they
          change it on first login.
        </p>
      </div>
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        {field("name", "Full name", { placeholder: "e.g. Riya Sharma", maxLength: 60 })}
        
        {/* Role dropdown ab sirf ek hi baar render hoga */}
        <label className="block space-y-2">
          <span className="text-sm font-bold text-slate-700">Role</span>
          <select
            value={form.role}
            onChange={(e) => set("role", e.target.value as NewStaff["role"])}
            className="input"
          >
            {roles.map((r) => (
              <option key={r} value={r}>
                {roleLabel[r]}
              </option>
            ))}
          </select>
        </label>

        {field("mobile", "Mobile number", {
          type: "tel",
          inputMode: "numeric",
          placeholder: "10-digit mobile",
        })}
        {field("email", "Email (optional)", {
          type: "email",
          placeholder: "name@example.com",
        })}
        {formError && (
          <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 sm:col-span-2">
            {formError}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
          <Button type="submit" loading={saving}>Add &amp; get login details</Button>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}