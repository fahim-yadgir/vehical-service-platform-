"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useBackHandler } from "@/lib/native/backStack";
import {
  Car,
  LayoutDashboard,
  CalendarDays,
  Users,
  BarChart3,
  CreditCard,
  Building2,
  LogOut,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Settings,
  IndianRupee,
  ClipboardList,
  Store,
  User,
  UserCircle,
  type LucideIcon,
} from "lucide-react";
import { signOut, roleLabels, type Role } from "../../lib/auth";
import { useSidebar } from "../layout/SidebarContext";

const menus: Record<Role, Array<[string, string, LucideIcon]>> = {
  customer: [
    ["Dashboard", "/customer/dashboard", LayoutDashboard],
    ["Service Centers", "/customer/serviceCenters", Store],
    ["My Bookings", "/customer/bookings", CalendarDays],
    ["Vehicles", "/customer/vehicles", Car],
    ["Profile", "/customer/profile", User],
  ],
  manager: [
    ["Dashboard", "/manager/dashboard", LayoutDashboard],
    ["Orders", "/manager/bookings", CalendarDays],
    ["Staff", "/manager/team", Users],
    ["Rates", "/manager/rates", IndianRupee],
    ["Profile", "/manager/profile", UserCircle],
  ],
  owner: [
    ["Dashboard", "/owner/dashboard", LayoutDashboard],
    ["All Orders", "/owner/allorders", ClipboardList],
    ["My Staff", "/owner/mystaff", Users],
    ["My Rates", "/owner/myrates", IndianRupee],
    ["Revenue", "/owner/revenue", BarChart3],
    ["Subscription", "/owner/subscription", CreditCard],
    ["Profile", "/owner/profile", User],
  ],
  admin: [
    ["Dashboard", "/admin/dashboard", LayoutDashboard],
    ["Tenants", "/admin/tenants", Building2],
    ["Users", "/admin/users", Users],
    ["Revenue", "/admin/revenue", BarChart3],
    ["Plans", "/admin/plans", CreditCard],
    ["Profile", "/admin/profile", User],
  ],
  staff: [
    ["Dashboard", "/staff/dashboard", LayoutDashboard],
    ["My Orders", "/staff/orders", ClipboardList],
    ["Profile", "/staff/profile", UserCircle],
  ],
};

const sidebarStyles = `
.autoserve-sidebar-shell {
  --bg: #fff8f1;
  --surface: #ffffff;
  --text: #173b39;
  --muted: #5f706e;
  --border: #fbe0c8;
  --teal: #0f4c4a;
  --teal-dark: #0b3a38;
  color: var(--text);
}

@keyframes autoserve-sidebar-rise {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.autoserve-sidebar-rise {
  animation: autoserve-sidebar-rise 0.35s ease-out backwards;
}

.autoserve-sidebar-shell aside {
  background-color: #ffffff !important;
  border-color: #fbe0c8 !important;
  color: #173b39 !important;
  width: min(17.5rem, 84vw);
}

@media (min-width: 768px) {
  .autoserve-sidebar-shell aside {
    width: 18rem;
  }
}

.autoserve-sidebar-shell .sidebar-link,
.autoserve-sidebar-shell .sidebar-action,
.autoserve-sidebar-shell .sidebar-toggle {
  transition: background-color 160ms ease, color 160ms ease, border-color 160ms ease, left 200ms ease-out, transform 150ms ease-out;
}

.autoserve-sidebar-shell .sidebar-toggle {
  background-color: #0f4c4a !important;
  border-color: #0f4c4a !important;
  color: #ffffff !important;
}

.autoserve-sidebar-shell .sidebar-toggle:hover {
  background-color: #0b3a38 !important;
  border-color: #0b3a38 !important;
  color: #ffffff !important;
}

.autoserve-sidebar-shell .sidebar-toggle svg {
  color: #ffffff !important;
  stroke: #ffffff !important;
}

.autoserve-sidebar-shell .sidebar-link:hover,
.autoserve-sidebar-shell .sidebar-action:hover {
  background: #fff4e9;
  color: #0f4c4a;
}

.autoserve-sidebar-shell .sidebar-link.active {
  background: #ffefe0;
  color: #c2410c;
  font-weight: 700;
}

.autoserve-sidebar-shell :is(a, button):focus-visible {
  outline: 2px solid #0f4c4a;
  outline-offset: 2px;
}

.autoserve-sidebar-shell :is(a, button):active {
  transform: scale(0.98);
}

@media (prefers-reduced-motion: reduce) {
  .autoserve-sidebar-shell,
  .autoserve-sidebar-shell *,
  .autoserve-sidebar-shell *::before,
  .autoserve-sidebar-shell *::after {
    animation: none !important;
    transition: none !important;
    transform: none !important;
  }
}

@media (prefers-color-scheme: dark) {
  .autoserve-sidebar-shell aside {
    background-color: #ffffff !important;
    border-color: #fbe0c8 !important;
    color: #173b39 !important;
  }
}
`;

export default function Sidebar({ role }: { role: Role }) {
  const { desktopOpen, mobileOpen, closeMobile, toggleDesktop } = useSidebar();
  const pathname = usePathname();
  const router = useRouter();
  useBackHandler(mobileOpen, closeMobile);

  // Keep sidebar visibly docked on desktop routes (including /owner/allorders) unless explicitly collapsed.
  const isDesktopVisible = desktopOpen !== false;

  const logout = async () => {
    await signOut();
    router.replace(role === "admin" ? "/admin/login" : "/login");
  };

  return (
    <div className="autoserve-sidebar-shell contents">
      <style>{sidebarStyles}</style>

      {/* Mobile: tap outside to close the drawer */}
      {mobileOpen && (
        <div
          onClick={closeMobile}
          className="fixed inset-0 z-30 bg-[#0f4c4a]/25 md:hidden"
          aria-hidden
        />
      )}

      {/* Desktop: arrow on sidebar edge with white icon */}
      <button
        type="button"
        onClick={toggleDesktop}
        aria-label={isDesktopVisible ? "Close sidebar" : "Open sidebar"}
        aria-expanded={isDesktopVisible}
        style={{ backgroundColor: "#0f4c4a", color: "#ffffff" }}
        className={`sidebar-toggle fixed z-50 hidden size-8 place-items-center rounded-full border border-[#0f4c4a] bg-[#0f4c4a] !text-white shadow-[0_1px_3px_rgba(15,76,74,0.18)] hover:bg-[#0b3a38] md:grid top-[max(1.25rem,env(safe-area-inset-top))] ${
          isDesktopVisible ? "md:left-[272px]" : "md:left-3"
        }`}
      >
        {isDesktopVisible ? (
          <ChevronsLeft size={18} color="#ffffff" className="!text-white" />
        ) : (
          <ChevronsRight size={18} color="#ffffff" className="!text-white" />
        )}
      </button>

      <aside
        aria-label="Sidebar navigation"
        className={`fixed inset-y-0 left-0 z-40 flex shrink-0 flex-col overflow-y-auto border-r border-[#fbe0c8] bg-white p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pl-[max(0.875rem,env(safe-area-inset-left))] pt-[max(1rem,env(safe-area-inset-top))] text-[#173b39] transition-transform duration-200 ease-out sm:p-5 md:sticky md:top-0 md:h-dvh md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${isDesktopVisible ? "md:flex" : "md:hidden"}`}
      >
        <div
          className="autoserve-sidebar-rise mb-5 flex items-center gap-2.5 pr-1 sm:mb-6 sm:gap-3"
          style={{ animationDelay: "0s" }}
        >
          <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#f97316] text-white sm:size-11">
            <Car size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-[15px] font-bold leading-tight tracking-tight text-[#0f4c4a] sm:truncate sm:text-[17px]">
              AutoServe
            </p>
            <p className="text-[11px] leading-snug text-[#5f706e] sm:truncate sm:text-xs">
              Service OS
            </p>
          </div>
        </div>

        <div
          className="autoserve-sidebar-rise mb-4 rounded-2xl bg-[#0f4c4a] p-3 text-white sm:mb-5 sm:p-4"
          style={{ animationDelay: "0.06s" }}
        >
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#ffefe0]">
            Workspace
          </p>
          <p className="mt-1 break-words text-[13px] font-bold leading-snug text-white sm:truncate sm:text-[15px]">
            {roleLabels[role]}
          </p>
          <div className="mt-2 flex items-center gap-2 text-[11px] leading-snug text-[#e2e8f0] sm:text-xs">
            <span className="size-2 shrink-0 rounded-full bg-emerald-400" />
            <span className="break-words sm:truncate">System operational</span>
          </div>
        </div>

        <nav aria-label="Primary menu" className="min-w-0 space-y-1">
          {menus[role].map(([label, url, Icon], idx) => {
            const inside = (u: string) =>
              pathname === u || pathname.startsWith(u + "/");
            const hasMoreSpecific = menus[role].some(
              ([, other]) =>
                other !== url && other.startsWith(url + "/") && inside(other),
            );
            const active =
              pathname === url || (inside(url) && !hasMoreSpecific);

            return (
              <Link
                key={url}
                href={url}
                onClick={closeMobile}
                aria-current={active ? "page" : undefined}
                style={{ animationDelay: `${0.1 + idx * 0.03}s` }}
                className={`autoserve-sidebar-rise sidebar-link relative flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-xl px-2.5 py-2.5 text-[13px] leading-snug sm:px-3 sm:text-sm ${
                  active
                    ? "active bg-[#ffefe0] font-bold text-[#c2410c]"
                    : "font-semibold text-[#173b39] hover:bg-[#fff4e9]"
                }`}
              >
                {active && (
                  <span
                    className="absolute inset-y-2 left-1 w-[3px] rounded-full bg-[#f97316]"
                    aria-hidden="true"
                  />
                )}
                <span className="flex min-w-0 items-center gap-2.5 pl-1 sm:gap-3">
                  <Icon
                    size={18}
                    className={`shrink-0 ${
                      active ? "text-[#c2410c]" : "text-[#5f706e]"
                    }`}
                  />
                  <span className="whitespace-normal break-words leading-snug sm:truncate">
                    {label}
                  </span>
                </span>
                {active && (
                  <ChevronRight
                    size={15}
                    className="shrink-0 text-[#c2410c]"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Phones only: on desktop, Logout lives in the avatar menu in the top bar. */}
        <button
          type="button"
          onClick={logout}
          className="sidebar-action mt-2 flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-[13px] font-bold leading-snug text-[#be123c] hover:bg-[#fff1f2] sm:gap-3 sm:px-3 sm:text-sm md:hidden"
        >
          <LogOut size={18} className="shrink-0" />
          <span className="whitespace-normal break-words sm:truncate">
            Logout
          </span>
        </button>

        <div className="mt-auto border-t border-[#fbe0c8] pt-4 sm:pt-6">
          <button
            type="button"
            className="sidebar-action flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-[13px] font-semibold leading-snug text-[#5f706e] hover:bg-[#fff4e9] hover:text-[#0f4c4a] sm:gap-3 sm:px-3 sm:text-sm"
          >
            <Settings size={18} className="shrink-0" />
            <span className="whitespace-normal break-words sm:truncate">
              Preferences
            </span>
          </button>
        </div>
      </aside>
    </div>
  );
}