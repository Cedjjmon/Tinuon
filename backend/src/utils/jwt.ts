import crypto from "crypto";
import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../config/env";
import { UserRole } from "../types/auth";

export interface JwtPayload {
  sub: string;
  jti: string;
  role: UserRole;
  email: string;
}

/**
 * Parses durations like "7d", "24h", "30m", "3600s" into milliseconds.
 */
export function parseDurationMs(input: string): number {
  const match = /^(\d+)([smhd])$/.exec(input.trim());
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const amount = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return amount * (multipliers[unit] ?? 1000);
}

export function signSessionToken(params: {
  userId: number;
  role: UserRole;
  email: string;
}): { token: string; tokenId: string; expiresAt: Date } {
  const tokenId = crypto.randomUUID();
  const expiresInMs = parseDurationMs(env.JWT_EXPIRES_IN);
  const expiresAt = new Date(Date.now() + expiresInMs);

  const payload: JwtPayload = {
    sub: String(params.userId),
    jti: tokenId,
    role: params.role,
    email: params.email,
  };

  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
  };

  const token = jwt.sign(payload, env.JWT_SECRET, options);
  return { token, tokenId, expiresAt };
}

export function verifySessionToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);
  if (typeof decoded === "string" || !decoded.sub || !decoded.jti) {
    throw new Error("Invalid token payload");
  }
  return decoded as JwtPayload;
}
