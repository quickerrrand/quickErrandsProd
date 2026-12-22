import { EntityManager } from "typeorm";
import { AuditLog } from "../admin/entities/audit-log.entity";

export interface AdminActionContext {
  adminId: string;
  reasonCode?: string;
  note: string;
  ip?: string;
  userAgent?: string;
}

/** Audit row written with the caller's EntityManager so it commits or rolls back with the change. */
export async function auditFinanceAction(
  em: EntityManager,
  ctx: AdminActionContext,
  action: string,
  resourceType: string,
  resourceId: string,
  beforeState?: unknown,
  afterState?: unknown,
): Promise<void> {
  await em.save(
    AuditLog,
    em.create(AuditLog, {
      actorId: ctx.adminId,
      actorRole: "SUPER_ADMIN",
      action,
      resourceType,
      resourceId,
      beforeState,
      afterState,
      reasonCode: ctx.reasonCode,
      note: ctx.note.trim(),
      ipAddress: ctx.ip?.slice(0, 45),
      userAgent: ctx.userAgent?.slice(0, 512),
    }),
  );
}
