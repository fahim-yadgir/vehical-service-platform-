import Link from "next/link";
import { ArrowRight, Car, Check } from "lucide-react";

/* The example booking shown in the hero card */
const tracker = [
  ["Booking placed", "done"],
  ["Pickup confirmed with OTP", "done"],
  ["Repair in progress", "now"],
  ["Quality check", "next"],
  ["Delivery confirmed with OTP", "next"],
];

const steps = [
  ["Book", "Pick a nearby service centre, your vehicle and a date."],
  ["Pickup", "Share the pickup OTP with the driver to hand over your vehicle."],
  ["Service", "Follow each stage, from inspection to quality check."],
  ["Delivery", "Confirm with the delivery OTP when your vehicle is back."],
];

const roles = [
  ["Customers", "Find centres, book a service and track it."],
  ["Owners", "See orders, staff, rates, revenue and reports."],
  ["Managers", "Assign drivers and move jobs forward."],
  ["Pickup staff", "View assigned orders, verify OTPs and add photo proof."],
];

const styles = `
.home-rise { animation: home-rise .5s ease-out backwards; }
.home-bar { transform-origin: left; animation: home-bar 1.2s .5s cubic-bezier(.3,.7,.2,1) backwards; }
.home-drive { animation: home-drive 1.2s .5s cubic-bezier(.3,.7,.2,1) backwards; }
@keyframes home-rise { from { opacity: 0; transform: translateY(14px); } }
@keyframes home-bar { from { transform: scaleX(0); } }
@keyframes home-drive { from { left: 0; } }
@media (prefers-reduced-motion: reduce) {
  .home-rise, .home-bar, .home-drive { animation: none; }
  .home-page * { transition: none !important; }
}
`;

const delay = (ms: number) => ({ animationDelay: `${ms}ms` });

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f97316]";

const primary = `inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#0f4c4a] px-6 font-semibold text-[#fff] transition hover:bg-[#0b3a38] active:scale-[.98] ${focus}`;

const secondary = `inline-flex min-h-12 items-center justify-center rounded-lg border border-[#f3cba8] bg-[#fff] px-6 font-semibold text-[#0f4c4a] transition hover:border-[#f97316] active:scale-[.98] ${focus}`;

const wrap = "mx-auto w-full max-w-6xl px-5 sm:px-8";

export default function Home() {
  return (
    <main className="home-page safe-top safe-bottom min-h-screen bg-[#fff8f1] text-[#173b39]">
      <style>{styles}</style>

      {/* Header */}
      <header className="border-b border-[#fbe0c8] bg-[#fff]">
        <div className={`${wrap} flex h-16 items-center justify-between`}>
          <span className="flex items-center gap-2 text-lg font-bold text-[#0f4c4a]">
            <span className="grid size-9 place-items-center rounded-lg bg-[#f97316] text-[#fff]">
              <Car size={20} />
            </span>
            AutoServe
          </span>
          <Link
            href="/login"
            className={`inline-flex min-h-11 items-center rounded-lg border border-[#f3cba8] px-5 font-semibold text-[#0f4c4a] transition hover:border-[#f97316] ${focus}`}
          >
            Log in
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className={`${wrap} grid items-center gap-10 py-10 lg:grid-cols-[1.15fr_1fr] lg:py-20`}>
        <div className="home-rise">
          <h1 className="text-4xl font-bold leading-[1.1] tracking-tight text-[#0f4c4a] sm:text-5xl lg:text-6xl">
            Smart Vehicle Service Management
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-[#5f706e]">
            Book a service, track your vehicle from pickup to delivery, and run
            your service centre from one platform.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/login" className={primary}>
              Get Started
              <ArrowRight size={18} />
            </Link>
            <Link href="/customer/dashboard" className={secondary}>
              Customer Demo
            </Link>
          </div>
        </div>

        {/* Example tracking card */}
        <div
          className="home-rise rounded-2xl border border-[#fbe0c8] bg-[#fff] p-5 sm:p-6"
          style={delay(120)}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-[#0f4c4a]">Sample booking</h2>
            <span className="rounded-md bg-[#fff1e5] px-2.5 py-1 text-sm font-medium text-[#c2410c]">
              In service
            </span>
          </div>

          {/* The car drives to the current progress point */}
          <div aria-hidden="true" className="relative mt-4 h-11">
            <Car
              size={28}
              className="home-drive absolute bottom-3 left-[calc(60%-14px)] text-[#0f4c4a]"
            />
            <div className="absolute inset-x-0 bottom-0 h-2 rounded-full bg-[#fbe0c8]">
              <div className="home-bar h-full w-3/5 rounded-full bg-[#f97316]" />
            </div>
          </div>

          <ol className="mt-4">
            {tracker.map(([label, state], i) => (
              <li
                key={label}
                className="home-rise flex min-h-11 items-center gap-3 border-t border-[#fbe0c8]"
                style={delay(250 + i * 90)}
              >
                <span
                  className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${
                    state === "done"
                      ? "border-[#0f4c4a] bg-[#0f4c4a] text-[#fff]"
                      : state === "now"
                        ? "border-[#f97316] bg-[#f97316]"
                        : "border-[#f3cba8]"
                  }`}
                >
                  {state === "done" && <Check size={12} strokeWidth={3} />}
                </span>
                <span className={state === "next" ? "text-[#5f706e]" : "font-medium"}>
                  {label}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* How it works */}
      <section className="border-y border-[#fbe0c8] bg-[#fff]">
        <div className={`${wrap} py-12`}>
          <h2 className="text-2xl font-bold text-[#0f4c4a] sm:text-3xl">How it works</h2>
          <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(([title, text], i) => (
              <li key={title} className="home-rise border-t-2 border-[#f97316] pt-4" style={delay(i * 100)}>
                <h3 className="font-semibold text-[#0f4c4a]">
                  {i + 1}. {title}
                </h3>
                <p className="mt-2 leading-7 text-[#5f706e]">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Roles */}
      <section className={`${wrap} py-12`}>
        <h2 className="text-2xl font-bold text-[#0f4c4a] sm:text-3xl">Made for everyone in the job</h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {roles.map(([title, text], i) => (
            <div key={title} className="home-rise" style={delay(i * 100)}>
              <div className="h-full rounded-xl border border-[#fbe0c8] bg-[#fff] p-5 transition hover:-translate-y-0.5 hover:border-[#f97316]">
                <h3 className="font-semibold text-[#0f4c4a]">{title}</h3>
                <p className="mt-2 leading-7 text-[#5f706e]">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Closing call to action */}
      <section className="bg-[#0f4c4a]">
        <div className={`${wrap} flex flex-col gap-5 py-10 sm:flex-row sm:items-center sm:justify-between`}>
          <h2 className="text-2xl font-bold text-[#fff]">Ready to book your next service?</h2>
          <Link
            href="/login"
            className={`inline-flex min-h-12 items-center justify-center rounded-lg bg-[#f97316] px-7 font-semibold text-[#102f2e] transition hover:bg-[#fb923c] active:scale-[.98] ${focus}`}
          >
            Get Started
          </Link>
        </div>
      </section>
    </main>
  );
}