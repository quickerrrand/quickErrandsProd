"use client";

import React, { useState } from "react";
import { adminApi, type AdminUserDto, type Page } from "@/lib/api/admin.api";
import { formatLagosDate } from "@/lib/buyer/format";
import { useAdmin, useAdminQuery } from "../admin-context";
import { AdminStatusBadge } from "../components/admin-status-badge";
import { REASON_CODES, useConfirmDialog } from "../components/admin-confirm-dialog";
import { QueryStatus } from "../components/not-available";

const PAGE_SIZE = 50;

export function userStatus(u: AdminUserDto): "ACTIVE" | "SUSPENDED" | "DELETED" {
  return u.status ?? (u.isActive === false ? "SUSPENDED" : "ACTIVE");
}

export function UsersModule() {
  const { notify } = useAdmin();
  const [search, setSearch] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [page, setPage] = useState(1);
  const key = `users:${submitted}:${page}`;
  const users = useAdminQuery<Page<AdminUserDto>>(key, () => adminApi.listUsers(submitted, page, PAGE_SIZE));
  const [dialog, confirm] = useConfirmDialog();
  const total = users.data?.total ?? 0;

  const changeStatus = (u: AdminUserDto, status: "ACTIVE" | "SUSPENDED") =>
    confirm({
      title: status === "SUSPENDED" ? "Suspend account" : "Reactivate account",
      description: `${u.fullName || u.email || u.id} will be ${status === "SUSPENDED" ? "signed out and blocked from using QuickErrand" : "able to sign in again"}.`,
      reasonCodes: status === "SUSPENDED" ? [...REASON_CODES.suspend] : [...REASON_CODES.reactivate],
      confirmLabel: status === "SUSPENDED" ? "Suspend" : "Reactivate",
      tone: status === "SUSPENDED" ? "danger" : "action",
      run: async (reason) => {
        const updated = await adminApi.setUserStatus(u.id, status, reason);
        users.update((prev) => ({
          total: prev?.total ?? 0,
          data: (prev?.data ?? []).map((x) => (x.id === u.id ? { ...x, ...updated, status: updated.status ?? status } : x)),
        }));
        notify(`Account ${status === "SUSPENDED" ? "suspended" : "reactivated"}.`);
      },
    });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">Users</h1>
        <p className="mt-1 text-xs text-text-muted">All accounts from the server. Suspending an account signs it out everywhere.</p>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setSubmitted(search.trim());
        }}
      >
        <label htmlFor="user-search" className="sr-only">Search users</label>
        <input id="user-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email or phone" className="h-10 flex-1 rounded-lg border border-border bg-surface px-3 text-sm focus:border-action focus:outline-none" />
        <button type="submit" className="rounded-lg bg-action px-4 text-sm font-medium text-on-action">Search</button>
      </form>
      <QueryStatus loading={users.loading} error={users.error} onRetry={users.reload} />
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="bg-surface-subtle text-text-muted">
            <tr>
              <th className="p-3 font-medium">Name</th>
              <th className="p-3 font-medium">Email</th>
              <th className="p-3 font-medium">Phone</th>
              <th className="p-3 font-medium">Role</th>
              <th className="p-3 font-medium">Joined</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {(users.data?.data ?? []).map((u) => {
              const status = userStatus(u);
              return (
                <tr key={u.id} className="border-t border-border">
                  <td className="p-3 font-medium text-text">{u.fullName || "—"}</td>
                  <td className="p-3">{u.email || "—"}</td>
                  <td className="p-3">{u.phone || "—"}</td>
                  <td className="p-3">{u.roles?.join(", ") || u.role || "—"}</td>
                  <td className="p-3">{u.createdAt ? formatLagosDate(u.createdAt) : "—"}</td>
                  <td className="p-3">
                    <AdminStatusBadge tone={status === "ACTIVE" ? "success" : "danger"}>{status}</AdminStatusBadge>
                  </td>
                  <td className="p-3 text-right">
                    {status === "ACTIVE" && (
                      <button type="button" onClick={() => changeStatus(u, "SUSPENDED")} className="font-medium text-danger hover:underline">Suspend</button>
                    )}
                    {status === "SUSPENDED" && (
                      <button type="button" onClick={() => changeStatus(u, "ACTIVE")} className="font-medium text-action hover:underline">Reactivate</button>
                    )}
                  </td>
                </tr>
              );
            })}
            {!users.loading && !users.error && (users.data?.data.length ?? 0) === 0 && (
              <tr><td colSpan={7} className="p-6 text-center text-text-muted">No accounts found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={total} pageSize={PAGE_SIZE} onPage={setPage} />
      {dialog}
    </div>
  );
}

export function Pager({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav aria-label="Pagination" className="flex items-center justify-end gap-3 text-xs text-text-muted">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded border border-border px-2 py-1 disabled:opacity-40">Previous</button>
      <span>Page {page} of {pages}</span>
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} className="rounded border border-border px-2 py-1 disabled:opacity-40">Next</button>
    </nav>
  );
}
