"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Car, CheckCircle2 } from "lucide-react";

import Button from "../../components/ui/Button";
import { isEmail } from "../../lib/validators";

type Step = "mobile" | "code" | "done";

async function post(url: string, body: object) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
}

export default function ForgotPassword() {
  const [step, setStep] = useState<Step>("mobile");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const run = async (task: () => Promise<void>) => {
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      await task();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const sendCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEmail(email.trim())) return setError("Enter a valid email address.");
    run(async () => {
      await post("/api/customer/auth/forgot-password", { email: email.trim() });
      setStep("code");
    });
  };

  const reset = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) return setError("Enter the 6-digit code.");
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return setError("Password must be at least 8 characters with a letter and a number.");
    }
    run(async () => {
      await post("/api/customer/auth/reset-password", { email: email.trim(), code, newPassword: password });
      setStep("done");
    });
  };

  return (
    <main className="mesh safe-top safe-bottom min-h-screen">
      <div className="container flex min-h-screen items-center justify-center">
        <div className="card w-full max-w-md p-6 sm:p-9">
          <Link href="/login" className="mb-6 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-700">
            <ArrowLeft size={16} />
            Back to login
          </Link>

          <div className="mb-6 flex items-center gap-3">
            <div className="grid size-12 place-items-center rounded-2xl bg-slate-950 text-orange-400">
              <Car />
            </div>
            <div>
              <p className="font-black">AutoServe</p>
              <p className="text-xs text-slate-400">Account recovery</p>
            </div>
          </div>

          {step === "done" ? (
            <div className="text-center">
              <div className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                <CheckCircle2 size={32} />
              </div>
              <h1 className="mt-5 text-2xl font-black">Password changed</h1>
              <p className="muted mt-2 text-sm">You have been signed out everywhere. Sign in with your new password.</p>
              <Link href="/login" className="btn btn-primary mt-7 min-h-12 w-full">
                Go to login
              </Link>
            </div>
          ) : step === "mobile" ? (
            <>
              <h1 className="text-3xl font-black">Forgot password?</h1>
              <p className="muted mt-1">Enter the email address on your account and we will send you a 6-digit code.</p>

              <form onSubmit={sendCode} className="mt-7 space-y-4" noValidate>
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  maxLength={100}
                  aria-label="Email address"
                  placeholder="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input min-h-12 w-full text-base"
                />
                {error && <p role="alert" className="text-sm font-semibold text-rose-600">{error}</p>}
                <Button type="submit" loading={loading} className="min-h-12 w-full">
                  Send code
                </Button>
              </form>

              <p className="mt-6 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
                No email on your account? Please contact support. Service centre owner, manager or staff? Ask your centre owner (or the platform admin, for owners) to reset your password.
              </p>
            </>
          ) : (
            <>
              <h1 className="text-3xl font-black">Enter the code</h1>
              <p className="muted mt-1">
                If <b className="text-slate-700">{email.trim()}</b> has an account, a code has been emailed to it. It is valid for 10 minutes. Check your spam folder too.
              </p>

              <form onSubmit={reset} className="mt-7 space-y-4" noValidate>
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  aria-label="6-digit code"
                  placeholder="6-digit code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  className="input min-h-12 w-full text-center text-xl font-black tracking-[.3em]"
                />
                <input
                  type="password"
                  autoComplete="new-password"
                  aria-label="New password"
                  placeholder="New password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input min-h-12 w-full text-base"
                />
                {error && <p role="alert" className="text-sm font-semibold text-rose-600">{error}</p>}
                <Button type="submit" loading={loading} className="min-h-12 w-full">
                  Change password
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setStep("mobile");
                    setCode("");
                    setError("");
                  }}
                  className="min-h-11 w-full text-sm font-bold text-slate-500"
                >
                  Use a different email
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}