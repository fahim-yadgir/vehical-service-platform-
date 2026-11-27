export type Role = "customer" | "manager" | "owner" | "admin" | "staff";
export const roleRoutes: Record<Role, string> = {
  customer: "/customer/dashboard",
  manager: "/manager/dashboard",
  owner: "/owner/dashboard",
  admin: "/admin/dashboard",
  staff: "/staff/dashboard",
};
export const roleLabels: Record<Role, string> = {
  customer: "Customer",
  manager: "Service Centre Manager",
  owner: "Business Owner",
  admin: "Platform Admin",
  staff: "Service Staff",
};
export const roleDescriptions: Record<Role, string> = {
  customer: "Vehicles, bookings, tracking and payments",
  manager: "Workshop operations and job cards",
  owner: "Business performance and subscriptions",
  admin: "Tenants, users, revenue and health",
  staff: "Your assigned orders, pickup routes and profile",
};
export function saveSession(role: Role) {
  if (typeof window !== "undefined")
    localStorage.setItem("vehicle-service-role", role);
}
export function getSessionRole(): Role | null {
  if (typeof window === "undefined") return null;
  const v = localStorage.getItem("vehicle-service-role");
  return v === "customer" || v === "manager" || v === "owner" || v === "admin" || v === "staff"
    ? v
    : null;
}
export function clearSession() {
  if (typeof window !== "undefined") {
    localStorage.removeItem("vehicle-service-role");
    localStorage.removeItem("vehicle-service-account");
  }
}
export async function signOut() {
  // Customer aur baaki roles ki cookie alag hai, isliye logout bhi alag endpoint se.
  const url = getSessionRole() === "customer" ? "/api/customer/auth/logout" : "/api/auth/logout";
  try {
    await fetch(url, { method: "POST" });
  } catch {
    // network fail hone par bhi local session saaf karo
  }
  clearSession();
}