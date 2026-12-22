"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormField, TextInput } from "@/components/ui/form-field";
import { ApiError } from "@/lib/api/api-client";
import { vendorApi, type VendorMemberDto, type VendorStaffRole } from "@/lib/api/vendor.api";
import { apiErrorText } from "./vendor-commerce-tabs";
import { useVendorWorkspace } from "./vendor-state";

const ROLE_LABEL: Record<VendorMemberDto["role"], string> = { OWNER: "Owner", MANAGER: "Manager", STAFF: "Staff" };

export function inviteErrorText(err: unknown): string {
  if (err instanceof ApiError && err.code === "ACCOUNT_NOT_FOUND") return "No QuickErrand account uses this phone number. Ask them to sign up first.";
  return apiErrorText(err, "The invite was not sent.");
}

/** Staff list for everyone with access; invite/role/remove only for the owner (server re-checks). */
export function VendorStaffPanel() {
  const { vendor, membership } = useVendorWorkspace();
  const isOwner = membership?.role === "OWNER";
  const [members, setMembers] = useState<VendorMemberDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<{ phone: string; role: VendorStaffRole }>({ phone: "", role: "STAFF" });
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const vendorId = vendor?.id;

  const fetchMembers = useCallback(
    () => (vendorId ? vendorApi.listMembers(vendorId).then(setMembers, (err) => setLoadError(apiErrorText(err, "Staff could not be loaded."))) : Promise.resolve()),
    [vendorId],
  );
  useEffect(() => void fetchMembers(), [fetchMembers]);
  const load = () => {
    setLoadError(null);
    void fetchMembers();
  };
  if (!vendorId) return null;

  async function run(key: string, fn: () => Promise<void>, ok: string, fail: (e: unknown) => string) {
    if (busy) return;
    setBusy(key);
    setMessage(null);
    try {
      await fn();
      setMessage({ ok: true, text: ok });
    } catch (err) {
      setMessage({ ok: false, text: fail(err) });
    } finally {
      setBusy(null);
    }
  }

  function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const phone = form.phone.replace(/[\s-]/g, "");
    if (!/^\+?\d{10,14}$/.test(phone)) return setMessage({ ok: false, text: "Enter the person's phone number." });
    void run("invite", async () => {
      const added = await vendorApi.addMember(vendorId!, { phone, role: form.role });
      setMembers((prev) => [...(prev ?? []), added]);
      setForm({ phone: "", role: "STAFF" });
    }, "Staff member added.", inviteErrorText);
  }

  const changeRole = (m: VendorMemberDto, role: VendorStaffRole) =>
    run(m.id, async () => {
      const saved = await vendorApi.updateMemberRole(vendorId, m.id, role);
      setMembers((prev) => (prev ?? []).map((x) => (x.id === m.id ? { ...x, ...saved, role: saved.role ?? role } : x)));
    }, "Role updated.", (err) => apiErrorText(err, "The role was not changed."));

  const remove = (m: VendorMemberDto) => {
    if (!window.confirm(`Remove ${nameOf(m)}? They lose access to this business immediately.`)) return;
    void run(m.id, async () => {
      await vendorApi.removeMember(vendorId, m.id);
      setMembers((prev) => (prev ?? []).filter((x) => x.id !== m.id));
    }, "Staff member removed.", (err) => apiErrorText(err, "The staff member was not removed."));
  };

  return (
    <section className="rounded-card border border-border bg-surface p-4" aria-label="Staff">
      <h2 className="font-medium">Staff</h2>
      <p className="mt-1 text-xs text-text-muted">Managers can edit the catalog and orders; staff can handle orders. {isOwner ? "" : "Only the owner can change staff."}</p>
      {loadError && <p role="alert" className="mt-2 text-xs text-danger">{loadError} <button type="button" className="underline" onClick={load}>Retry</button></p>}
      {members === null && !loadError && <p role="status" className="mt-2 text-sm text-text-muted">Loading staff…</p>}
      <ul className="mt-2 divide-y divide-border">
        {(members ?? []).map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>
              <span className="block font-medium">{nameOf(m)}</span>
              <span className="text-xs text-text-muted">{m.phone ?? m.account?.phone ?? ""}</span>
            </span>
            {isOwner && m.role !== "OWNER" ? (
              <span className="flex items-center gap-2">
                <label className="sr-only" htmlFor={`role-${m.id}`}>Role for {nameOf(m)}</label>
                <select id={`role-${m.id}`} value={m.role} disabled={busy !== null} onChange={(e) => void changeRole(m, e.target.value as VendorStaffRole)} className="min-h-9 rounded-lg border border-border bg-surface px-2 text-xs">
                  <option value="MANAGER">Manager</option>
                  <option value="STAFF">Staff</option>
                </select>
                <Button variant="ghost" className="min-h-9 px-2 text-xs text-danger" disabled={busy !== null} onClick={() => remove(m)}>Remove</Button>
              </span>
            ) : (
              <span className="text-xs text-text-muted">{ROLE_LABEL[m.role] ?? m.role}</span>
            )}
          </li>
        ))}
      </ul>
      {isOwner && (
        <form onSubmit={invite} className="mt-3 grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end" aria-label="Add staff member">
          <FormField label="Phone number" htmlFor="staff-phone" hint="They must already have a QuickErrand account."><TextInput id="staff-phone" type="tel" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></FormField>
          <FormField label="Role" htmlFor="staff-role">
            <select id="staff-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as VendorStaffRole })} className="min-h-11 w-full rounded-lg border border-border bg-surface px-2 text-sm">
              <option value="STAFF">Staff</option>
              <option value="MANAGER">Manager</option>
            </select>
          </FormField>
          <Button type="submit" disabled={busy !== null}>{busy === "invite" ? "Adding…" : "Add staff"}</Button>
        </form>
      )}
      {message && <p role={message.ok ? "status" : "alert"} className={`mt-2 text-xs ${message.ok ? "text-success" : "text-danger"}`}>{message.text}</p>}
    </section>
  );
}

function nameOf(m: VendorMemberDto): string {
  return m.fullName ?? m.account?.fullName ?? m.phone ?? m.account?.phone ?? "Team member";
}
