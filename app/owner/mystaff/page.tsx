"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import Topbar from "../../../components/navbar/Topbar";
import DataTable from "../../../components/tables/DataTable";
import Badge from "../../../components/ui/Badge";
import Button from "../../../components/ui/Button";
import AddStaffForm, { type NewStaff } from "../../../components/owner/AddStaffForm";
import WhatsAppCredentialsModal from "../../../components/admin/WhatsAppCredentialsModal";
import { isEmail } from "../../../lib/validators";
import { useOwnerSubscription } from "../../../lib/ownerTenant";
import { useStaff, type StaffMember } from "../../../lib/staff";

type Filter = "all" | "Manager" | "staff";
type Credentials = { owner: string; centre: string; mobile: string; password: string; staffRole: string; reset: boolean };

const tabs: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "Manager", label: "Managers" },
  { value: "staff", label: "Staff / Drivers" },
];

const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export default function MyStaff() {
  const sub = useOwnerSubscription();
  const centreName = sub?.tenant.name ?? "";
  const { staff, loaded, error: loadError, reload, createMember, updateMember, resetPassword, removeMember } = useStaff();

  const [showForm, setShowForm] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);

  // State for staff removal/delete confirmation popup
  const [staffToRemove, setStaffToRemove] = useState<StaffMember | null>(null);
  const [removing, setRemoving] = useState(false);
  // The member whose Edit popup is open (read from the list so Suspend/Activate shows right away)
  const [editingId, setEditingId] = useState<string | null>(null);

  const mine = staff ?? [];
  const shown = mine.filter((m) => filter === "all" || m.role === filter);
  const editing = mine.find((m) => m.id === editingId) ?? null;

  const roleName = (role: StaffMember["role"]) => (role === "staff" ? "Staff (Driver)" : "Manager");

  // Errors yahan nahi pakde jaate: AddStaffForm unhe form ke andar dikhata hai.
  async function createStaff(data: NewStaff) {
    const { credentials: c } = await createMember({ name: data.name, mobile: data.mobile, email: data.email, role: data.role });
    setShowForm(false);
    setCredentials({ owner: data.name, centre: centreName, mobile: c.mobile, password: c.temporaryPassword, staffRole: roleName(data.role), reset: false });
  }

  async function saveDetails(m: StaffMember, changes: { name: string; email: string }) {
    await updateMember(m.id, changes); // email "" matlab hata do
    setEditingId(null);
    setNotice({ tone: "ok", text: `${changes.name}'s details were saved.` });
  }

  async function toggleStatus(m: StaffMember) {
    const next = m.status === "Active" ? "Suspended" : "Active";
    await updateMember(m.id, { status: next });
    setNotice({ tone: "ok", text: `${m.name} is now ${next.toLowerCase()}.${next === "Suspended" ? " They can no longer sign in." : ""}` });
  }

  async function resetMemberPassword(m: StaffMember) {
    const c = await resetPassword(m.id);
    setEditingId(null);
    setCredentials({ owner: m.name, centre: centreName, mobile: c.mobile, password: c.temporaryPassword, staffRole: roleName(m.role), reset: true });
  }

  async function confirmRemoveStaff() {
    if (!staffToRemove || removing) return;
    const m = staffToRemove;
    setRemoving(true);
    try {
      await removeMember(m.id);
      setNotice({ tone: "ok", text: `${m.name} was removed.` });
    } catch (err) {
      setNotice({ tone: "warn", text: err instanceof Error ? err.message : "Could not remove this person." });
    } finally {
      setStaffToRemove(null);
      setRemoving(false);
    }
  }

  const count = (f: Filter) => (f === "all" ? mine.length : mine.filter((m) => m.role === f).length);

  return (
    <>
      <Topbar title="My Staff" subtitle="Add and manage your managers and staff" />
      <div className="container">
        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Staff filters">
            {tabs.map((t) => (
              <button
                key={t.value}
                type="button"
                aria-pressed={filter === t.value}
                onClick={() => setFilter(t.value)}
                className={`whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition ${filter === t.value ? "bg-orange-50 text-orange-700" : "text-slate-600 hover:bg-slate-50"}`}
              >
                {t.label} <span className="opacity-70">{count(t.value)}</span>
              </button>
            ))}
          </div>
          <Button disabled={!loaded} onClick={() => setShowForm((v) => !v)}>{showForm ? "Close form" : "Add manager / staff"}</Button>
        </div>

        {loadError && !loaded && (
          <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
            <span>{loadError}</span>
            <button type="button" onClick={() => reload()} className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-bold hover:bg-rose-100">
              Try again
            </button>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className={`mb-5 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-semibold ${notice.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss" className="font-black opacity-60 hover:opacity-100">×</button>
          </div>
        )}

        {showForm && <AddStaffForm onCreate={createStaff} onCancel={() => setShowForm(false)} />}

        <DataTable
          headers={["Name", "Role", "Mobile", "Joined", "Status", "Action"]}
          rows={shown.map((m) => [
            <b key="n">{m.name}</b>,
            m.role === "staff" ? "Staff / Driver" : "Manager",
            m.mobile,
            fmt(m.createdAt),
            <Badge key="s" tone={m.status === "Active" ? "green" : "red"}>{m.status}</Badge>,
            <div key="a" className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setEditingId(m.id)} aria-label={`Edit ${m.name}`} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700">Edit</button>
              <button type="button" onClick={() => setStaffToRemove(m)} aria-label={`Remove ${m.name}`} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50">Remove</button>
            </div>,
          ])}
        />
        {!loaded ? (
          !loadError && <p className="py-10 text-center text-sm text-slate-500">Loading your team…</p>
        ) : (
          shown.length === 0 && (
            <p className="py-10 text-center text-sm text-slate-500">
              {mine.length === 0 ? "No staff yet. Add your first manager or staff member." : "No one matches this filter."}
            </p>
          )
        )}
      </div>

      {/* Edit popup: details, Suspend / Activate and Reset password */}
      {editing && (
        <EditStaffModal
          key={editing.id}
          member={editing}
          onClose={() => setEditingId(null)}
          onSave={(changes) => saveDetails(editing, changes)}
          onToggleStatus={() => toggleStatus(editing)}
          onResetPassword={() => resetMemberPassword(editing)}
        />
      )}

      {/* Custom Staff Removal Confirmation Modal */}
      {staffToRemove && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div role="dialog" aria-modal="true" aria-label="Remove staff confirmation" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Remove staff member</h3>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to remove <strong className="text-slate-900">{staffToRemove.name}</strong>? They will no longer be able to sign in.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={removing}
                onClick={() => setStaffToRemove(null)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removing}
                onClick={confirmRemoveStaff}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {removing ? "Removing…" : "Remove"}
              </button>
            </div>
          </div>
        </div>
      )}

      {credentials && <WhatsAppCredentialsModal {...credentials} variant="staff" onClose={() => setCredentials(null)} />}
    </>
  );
}

type EditProps = {
  member: StaffMember;
  onClose: () => void;
  onSave: (changes: { name: string; email: string }) => Promise<void>;
  onToggleStatus: () => Promise<void>;
  onResetPassword: () => Promise<void>;
};

function EditStaffModal({ member, onClose, onSave, onToggleStatus, onResetPassword }: EditProps) {
  const [name, setName] = useState(member.name);
  const [email, setEmail] = useState(member.email ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Har action ek ek karke chalta hai. Fail ho to server ka message modal ke andar dikhta hai.
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    if (!cleanName) return setError("Enter the name.");
    if (cleanEmail && !isEmail(cleanEmail)) return setError("Enter a valid email address.");
    void run(() => onSave({ name: cleanName, email: cleanEmail }));
  }

  const close = () => {
    if (!busy) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${member.name}`}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-lg font-black text-slate-900">Edit {member.role === "staff" ? "staff / driver" : "manager"}</h3>
            <div className="mt-2">
              <Badge tone={member.status === "Active" ? "green" : "red"}>{member.status}</Badge>
            </div>
          </div>
          <button type="button" onClick={close} disabled={busy} aria-label="Close" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={submit} noValidate className="mt-4 space-y-4">
          <label className="block space-y-2">
            <span className="text-sm font-bold text-slate-700">Name</span>
            <input
              className="input"
              maxLength={60}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
            />
          </label>
          <label className="block space-y-2">
            <span className="text-sm font-bold text-slate-700">Email (optional)</span>
            <input
              type="email"
              className="input"
              value={email}
              placeholder="name@example.com"
              onChange={(e) => {
                setEmail(e.target.value);
                setError("");
              }}
            />
          </label>
          <div>
            <p className="text-sm font-bold text-slate-700">Mobile (login)</p>
            <p className="mt-1 text-sm font-bold text-slate-900">{member.mobile}</p>
            <p className="muted mt-1 text-xs">The mobile number is the login, so it cannot be changed here.</p>
          </div>
          {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{error}</p>}
          <Button type="submit" loading={busy}>Save changes</Button>
        </form>

        <div className="mt-6 space-y-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="muted max-w-[14rem] text-xs">
              {member.status === "Active" ? "A suspended person cannot sign in." : "Activating lets this person sign in again."}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(onToggleStatus)}
              className={`rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50 ${member.status === "Active" ? "border-rose-200 text-rose-700 hover:bg-rose-50" : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"}`}
            >
              {member.status === "Active" ? "Suspend" : "Activate"}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="muted max-w-[14rem] text-xs">Creates a new temporary password and sends it on WhatsApp.</p>
            <button type="button" disabled={busy} onClick={() => void run(onResetPassword)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              Reset password
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}