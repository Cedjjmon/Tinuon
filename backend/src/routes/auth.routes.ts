import bcrypt from "bcryptjs";
import { Router, Request, Response } from "express";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { z } from "zod";
import { env } from "../config/env";
import { pool } from "../db/pool";
import { requireAuth } from "../middleware/auth";
import { UserRole } from "../types/auth";
import { logAuditEvent } from "../utils/audit";
import { AppError, asyncHandler } from "../utils/http";
import { parseDurationMs, signSessionToken } from "../utils/jwt";

const router = Router();

const registerSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(191),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long.")
    .max(128, "Password is too long."),
  firstName: z.string().trim().min(1, "First name is required.").max(100),
  lastName: z.string().trim().min(1, "Last name is required.").max(100),
  employeeId: z
    .string()
    .trim()
    .max(64)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  // Active flow is TEACHER/ADVISER; ADMIN/PARENT/STUDENT schema hooks exist for later phases.
  role: z.enum(["TEACHER", "ADVISER"]).optional().default("TEACHER"),
});

const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(191),
  password: z.string().min(1, "Password is required.").max(128),
  rememberMe: z.boolean().optional().default(true),
});

interface UserRow extends RowDataPacket {
  id: number;
  email: string;
  password_hash: string;
  employee_id: string | null;
  first_name: string;
  last_name: string;
  role: UserRole;
  is_active: number;
  last_login_at: string | null;
  created_at: string;
}

interface AcademicYearRow extends RowDataPacket {
  id: number;
  label: string;
  start_date: string;
  end_date: string;
  is_current: number;
}

function setSessionCookie(res: Response, token: string, rememberMe: boolean): void {
  const maxAge = rememberMe ? parseDurationMs(env.JWT_EXPIRES_IN) : undefined;
  res.cookie(env.AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    ...(maxAge ? { maxAge } : {}),
  });
}

function toPublicUser(row: {
  id: number;
  email: string;
  employee_id: string | null;
  first_name: string;
  last_name: string;
  role: UserRole;
  is_active: number | boolean;
  last_login_at?: string | null;
  created_at?: string;
}) {
  return {
    id: Number(row.id),
    email: row.email,
    employeeId: row.employee_id,
    firstName: row.first_name,
    lastName: row.last_name,
    role: row.role,
    isActive: Boolean(row.is_active),
    lastLoginAt: row.last_login_at ?? null,
    createdAt: row.created_at ?? null,
  };
}

router.post(
  "/register",
  asyncHandler(async (req: Request, res: Response) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "Validation failed.", parsed.error.flatten().fieldErrors);
    }

    const { email, password, firstName, lastName, employeeId, role } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    const [existing] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [normalizedEmail]
    );
    if (existing.length > 0) {
      throw new AppError(409, "An account with this email already exists.");
    }

    if (employeeId) {
      const [existingEmp] = await pool.execute<RowDataPacket[]>(
        "SELECT id FROM users WHERE employee_id = ? LIMIT 1",
        [employeeId]
      );
      if (existingEmp.length > 0) {
        throw new AppError(409, "An account with this employee ID already exists.");
      }
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO users (email, password_hash, employee_id, first_name, last_name, role, is_active, last_login_at)
       VALUES (?, ?, ?, ?, ?, ?, TRUE, NOW())`,
      [normalizedEmail, passwordHash, employeeId ?? null, firstName, lastName, role]
    );

    const userId = result.insertId;
    const { token, tokenId, expiresAt } = signSessionToken({
      userId,
      role,
      email: normalizedEmail,
    });

    const ipAddress = (req.ip || req.socket?.remoteAddress || null)?.slice(0, 45) ?? null;
    const userAgent = req.get("user-agent")?.slice(0, 255) ?? null;

    await pool.execute(
      `INSERT INTO user_sessions (user_id, token_id, expires_at, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, tokenId, expiresAt, ipAddress, userAgent]
    );

    await logAuditEvent({
      actorUserId: userId,
      action: "USER_REGISTERED",
      entityType: "users",
      entityId: userId,
      newValues: { email: normalizedEmail, role },
      req,
    });

    setSessionCookie(res, token, true);

    res.status(201).json({
      token,
      user: {
        id: userId,
        email: normalizedEmail,
        employeeId: employeeId ?? null,
        firstName,
        lastName,
        role,
        isActive: true,
      },
    });
  })
);

router.post(
  "/login",
  asyncHandler(async (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "Validation failed.", parsed.error.flatten().fieldErrors);
    }

    const { email, password, rememberMe } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    const [rows] = await pool.execute<UserRow[]>(
      `SELECT id, email, password_hash, employee_id, first_name, last_name, role, is_active, last_login_at, created_at
       FROM users
       WHERE email = ? AND deleted_at IS NULL
       LIMIT 1`,
      [normalizedEmail]
    );

    const user = rows[0];
    if (!user) {
      throw new AppError(401, "Invalid email or password.");
    }

    const passwordValid = await bcrypt.compare(password, user.password_hash);
    if (!passwordValid) {
      throw new AppError(401, "Invalid email or password.");
    }

    if (!user.is_active) {
      throw new AppError(403, "This account has been disabled. Contact your administrator.");
    }

    await pool.execute("UPDATE users SET last_login_at = NOW() WHERE id = ?", [user.id]);

    const { token, tokenId, expiresAt } = signSessionToken({
      userId: Number(user.id),
      role: user.role,
      email: user.email,
    });

    const ipAddress = (req.ip || req.socket?.remoteAddress || null)?.slice(0, 45) ?? null;
    const userAgent = req.get("user-agent")?.slice(0, 255) ?? null;

    await pool.execute(
      `INSERT INTO user_sessions (user_id, token_id, expires_at, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?)`,
      [user.id, tokenId, expiresAt, ipAddress, userAgent]
    );

    await logAuditEvent({
      actorUserId: Number(user.id),
      action: "USER_LOGIN",
      entityType: "users",
      entityId: Number(user.id),
      req,
    });

    setSessionCookie(res, token, rememberMe);

    res.status(200).json({
      token,
      user: toPublicUser(user),
    });
  })
);

router.post(
  "/logout",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    if (req.user) {
      await pool.execute(
        "UPDATE user_sessions SET revoked_at = NOW() WHERE token_id = ? AND user_id = ?",
        [req.user.sessionTokenId, req.user.id]
      );
      await logAuditEvent({
        actorUserId: req.user.id,
        action: "USER_LOGOUT",
        entityType: "users",
        entityId: req.user.id,
        req,
      });
    }

    res.clearCookie(env.AUTH_COOKIE_NAME, { path: "/" });
    res.status(200).json({ message: "Signed out successfully." });
  })
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const [ayRows] = await pool.execute<AcademicYearRow[]>(
      `SELECT id, label, DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date, is_current
       FROM academic_years
       ORDER BY is_current DESC, start_date DESC
       LIMIT 1`
    );

    res.status(200).json({
      user: req.user,
      activeAcademicYear: ayRows[0]
        ? {
            id: Number(ayRows[0].id),
            label: ayRows[0].label,
            startDate: ayRows[0].start_date,
            endDate: ayRows[0].end_date,
            isCurrent: Boolean(ayRows[0].is_current),
          }
        : null,
    });
  })
);

export default router;
