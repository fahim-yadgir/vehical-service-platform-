import Link from "next/link";
import { ArrowLeft, Car, KeyRound } from "lucide-react";

/** Password reset sirf admin karta hai, isliye yahan sirf batate hain ki kya karna hai. */
export default function ForgotPassword() {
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

          <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-orange-50 text-orange-500">
            <KeyRound size={24} />
          </div>
          <h1 className="text-3xl font-black">Forgot your password?</h1>
          <p className="muted mt-2 text-sm">
            For your security, passwords are reset by the AutoServe admin. Contact the admin and tell them the mobile
            number you registered with. You will get a temporary password, and you can change it from your profile after you sign in.
          </p>

          <p className="mt-6 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
            Service centre manager or staff? Ask your centre owner to reset your password. Centre owners should contact the admin.
          </p>

          <Link href="/login" className="btn btn-primary mt-6 min-h-12 w-full">
            Back to login
          </Link>
        </div>
      </div>
    </main>
  );
}