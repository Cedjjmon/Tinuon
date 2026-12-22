import { NextFunction, Request, Response } from "express";
import { RowDataPacket } from "mysql2/promise";
import { env } from "../config/env";
import { pool } from "../db/pool";
import { UserRole } from "../types/auth";
import { AppError } from "../utils/http";
import { verifySessionToken } from "../utils/jwt";

interface SessionUserRow extends RowDataPacket {
  id: number;
  email: string;
  employee_id: string | null;
  first_name: string;
  last_name: string;
  role: UserRole;
  is_active: number;
  token_id: string;
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = req.cookies?.[env.AUTH_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.trim()) {
    return cookieToken.trim();
  }
  return null;
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractToken(req);
    if (!token) {
      throw new AppError(401, "Authentication required. Please sign in.");
    }

    let payload;
    try {
      payload = verifySessionToken(token);
    } catch {
      throw new AppError(401, "Invalid or expired session token.");
    }

    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new AppError(401, "Invalid session subject.");
    }

    const [rows] = await pool.execute<SessionUserRow[]>(
      `SELECT u.id, u.email, u.employee_id, u.first_name, u.last_name, u.role, u.is_active, s.token_id
       FROM user_sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.token_id = ?
         AND s.user_id = ?
         AND s.revoked_at IS NULL
         AND s.expires_at > NOW()
         AND u.deleted_at IS NULL
       LIMIT 1`,
      [payload.jti, userId]
    );

    const row = rows[0];
    if (!row) {
      throw new AppError(401, "Session has expired or been revoked. Please sign in again.");
    }
    if (!row.is_active) {
      throw new AppError(403, "Your account is currently disabled.");
    }

    req.user = {
      id: Number(row.id),
      email: row.email,
      employeeId: row.employee_id,
      firstName: row.first_name,
      lastName: row.last_name,
      role: row.role,
      isActive: Boolean(row.is_active),
      sessionTokenId: row.token_id,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError(401, "Authentication required."));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(403, `Access restricted. Required role: ${allowedRoles.join(" or ")}.`)
      );
    }
    next();
  };
}
