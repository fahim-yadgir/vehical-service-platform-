"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Car, CheckCircle2, MapPin, Sparkles } from "lucide-react";

import Input from "../../components/ui/Input";
import PasswordInput from "../../components/ui/PasswordInput";
import Button from "../../components/ui/Button";

import { roleRoutes, saveSession, type Role } from "../../lib/auth";
import { saveServerAccount } from "../../lib/tenantAccounts";
import { clearOwnerTenantId } from "../../lib/ownerTenant";
import { isMobile } from "../../lib/validators";

// Do alag login: customers ka data alag database me hai, isliye API bhi alag.
type Portal = "customer" | "centre";

const portals: { value: Portal; label: string; hint: string }[] = [
  { value: "customer", label: "Customer", hint: "Book and track your vehicle service." },
  { value: "centre", label: "Service centre", hint: "For owners, managers and staff." },
];

type LoginUser = {
  name: string;
  role: Role;
  tenantId?: string | null;
  email?: string | null;
};

const highlights = [
  "Book service at garages near you",
  "Track your vehicle live, from pickup to delivery",
  "Pay and download invoices in one place",
];

export default function Login() {
  const router = useRouter();

  const [portal, setPortal] = useState<Portal>("customer");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!isMobile(mobile)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      const res = await fetch(portal === "customer" ? "/api/customer/auth/login" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(portal === "customer" ? { mobile, password } : { mobile, password, portal: "centre" }),
      });
      const data = (await res.json().catch(() => null)) as { user?: LoginUser; error?: string } | null;

      if (!res.ok || !data?.user) {
        setError(data?.error ?? "Could not sign in. Please try again.");
        return;
      }

      const user = data.user;
      if (user.role === "admin") {
        setError("Admins sign in from the admin login page.");
        return;
      }

      saveSession(user.role);
      // Purane (localStorage wale) pages ke liye local record. Password isme nahi jaata.
      saveServerAccount({ mobile, name: user.name, email: user.email, role: user.role, tenantId: user.tenantId ?? "" });
      // Owner/manager/staff ke data wale pages jab tak API par nahi aate, wo demo tenant se chalte hain.
      if (user.role !== "customer") clearOwnerTenantId();

      router.push(roleRoutes[user.role]);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mesh safe-top safe-bottom min-h-screen">
      <div className="container grid min-h-screen items-center gap-10 lg:grid-cols-2">
        {/* LEFT SECTION */}
        <section className="fade-up hidden lg:block">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-orange-50 px-4 py-2 text-sm font-bold text-orange-700">
            <Sparkles size={16} />
            Vehicle service, simplified
          </div>

          <h1 className="text-6xl font-black leading-[.98] tracking-[-0.05em]">
            Your vehicle.
            <br />
            <span className="text-orange-500">Serviced smarter.</span>
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-600">
            Sign in to book, track and manage your vehicle service.
          </p>

          <ul className="mt-8 max-w-md space-y-3">
            {highlights.map((item) => (
              <li key={item} className="flex items-start gap-3 text-slate-700">
                <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-500" />
                {item}
              </li>
            ))}
          </ul>

          <div className="mt-10 inline-flex items-center gap-2 text-sm text-slate-500">
            <MapPin size={16} className="text-orange-500" />
            Workshops near you, just a tap away
          </div>
        </section>

        {/* LOGIN SECTION */}
        <section className="fade-up-2">
          <div className="card mx-auto max-w-md p-7 sm:p-9">
            {/* LOGO */}
            <div className="mb-8 flex items-center gap-3">
              <div className="grid size-12 place-items-center rounded-2xl bg-slate-950 text-orange-400">
                <Car />
              </div>
              <div>
                <p className="font-black">AutoServe</p>
                <p className="text-xs text-slate-400">Service OS</p>
              </div>
            </div>

            <h2 className="text-3xl font-black">Welcome back</h2>
            <p className="muted mt-1">Sign in with your mobile number.</p>

            <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Sign in as">
                  {portals.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => {
                        setPortal(p.value);
                        setError("");
                      }}
                      aria-pressed={portal === p.value}
                      className={`rounded-xl border px-2 py-2.5 text-sm font-bold transition ${
                        portal === p.value
                          ? "border-orange-300 bg-orange-50 text-orange-700"
                          : "border-slate-200 bg-white text-slate-600 hover:border-orange-200"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-slate-400">{portals.find((p) => p.value === portal)?.hint}</p>
              </div>

              <Input
                required
                label="Mobile number"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                placeholder="10-digit mobile number"
                autoComplete="username"
                value={mobile}
                onChange={(e) => setMobile(e.target.value.replace(/\D/g, ""))}
              />

              <div>
                <PasswordInput
                  maxLength={200}
                  required
                  label="Password"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <div className="mt-2 text-right">
                  <Link
                    href="/forgot-password"
                    className="text-xs font-bold text-orange-600 hover:text-orange-700"
                  >
                    Forgot password?
                  </Link>
                </div>
              </div>

              {error && (
                <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {error}
                </p>
              )}

              <Button type="submit" loading={loading} className="w-full">
                Sign in
                <ArrowRight size={17} />
              </Button>
            </form>

            {portal === "customer" && (
              <p className="mt-6 text-center text-sm text-slate-500">
                New here?{" "}
                <Link className="font-bold text-orange-600 hover:text-orange-700" href="/register">
                  Create account
                </Link>
              </p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}