import { Request } from "express";
import { pool } from "../db/pool";

export async function logAuditEvent(params: {
  actorUserId: number | null;
  action: string;
  entityType: string;
  entityId?: number | null;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  req?: Request;
}): Promise<void> {
  try {
    const ipAddress = params.req
      ? (params.req.ip || params.req.socket?.remoteAddress || null)?.slice(0, 45) ?? null
      : null;
    const userAgent = params.req?.get("user-agent")?.slice(0, 255) ?? null;

    await pool.execute(
      `INSERT INTO audit_logs
        (actor_user_id, action, entity_type, entity_id, old_values, new_values, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.actorUserId,
        params.action,
        params.entityType,
        params.entityId ?? null,
        params.oldValues ? JSON.stringify(params.oldValues) : null,
        params.newValues ? JSON.stringify(params.newValues) : null,
        ipAddress,
        userAgent,
      ]
    );
  } catch (err) {
    // Do not fail core user requests if non-critical audit logging encounters a transient issue
    console.warn("[audit] Failed to write audit log:", err instanceof Error ? err.message : err);
  }
}
