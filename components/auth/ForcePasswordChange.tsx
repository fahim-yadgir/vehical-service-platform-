"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import Button from "../ui/Button";
import PasswordInput from "../ui/PasswordInput";
import { getSessionRole, signOut } from "../../lib/auth";
import { useBackHandler } from "@/lib/native/backStack";

type MeResponse = { user?: { name?: string; mustChangePassword?: boolean } };

/** Full-screen popup shown after the first login with a temporary password. It cannot be closed without changing the password. */
export default function ForcePasswordChange() {
  const router = useRouter();
  const [name, setName] = useState<string | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Back button handler: active when the popup is open, but blocks closing since the change is mandatory
  useBackHandler(name !== null, () => {});

  // Server batata hai ki temporary password abhi badalna baaki hai ya nahi. Customers ko temporary password nahi milta.
  useEffect(() => {
    if (getSessionRole() === "customer") return;
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<MeResponse>) : null))
      .then((data) => {
        if (!cancelled && data?.user?.mustChangePassword) setName(data.user.name ?? "there");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (name === null) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) return setError("Password must be at least 8 characters and include a letter and a number.");
    if (next === current) return setError("New password must be different from the temporary password.");
    if (next !== confirm) return setError("Passwords do not match.");

    setSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(res.status === 401 ? "Your session has expired. Please sign in again." : (data?.error ?? "Could not change the password."));
        return;
      }
      setName(null);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const logout = async () => {
    await signOut();
    router.replace("/login"); // router.push ki jagah replace for clean history
  };

  return (
    <div className="overlay-safe fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70">
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label="Set a new password" className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-orange-50 text-orange-500"><KeyRound size={20} /></div>
          <div>
            <h2 className="text-lg font-black text-slate-900">Set a new password</h2>
            <p className="text-sm text-slate-500">Hi {name.split(" ")[0]}, you signed in with a temporary password. Choose your own to continue.</p>
          </div>
        </div>

        <PasswordInput maxLength={200} label="Temporary password" value={current} onChange={(e) => { setCurrent(e.target.value); setError(""); }} autoComplete="current-password" required autoFocus />
        <PasswordInput maxLength={200} label="New password" value={next} onChange={(e) => { setNext(e.target.value); setError(""); }} autoComplete="new-password" required />
        <PasswordInput maxLength={200} label="Confirm new password" value={confirm} onChange={(e) => { setConfirm(e.target.value); setError(""); }} autoComplete="new-password" required />
        <p className="text-xs text-slate-400">At least 8 characters, with a letter and a number.</p>

        {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

        <Button type="submit" loading={saving} className="w-full">Save password &amp; continue</Button>
        <button type="button" onClick={logout} className="w-full text-center text-sm font-semibold text-slate-500 hover:text-slate-700">Log out instead</button>
      </form>
    </div>
  );
}