export type UserRole = "TEACHER" | "ADVISER" | "ADMIN" | "PARENT" | "STUDENT";

export const ACTIVE_TEACHER_ROLES: readonly UserRole[] = ["TEACHER", "ADVISER", "ADMIN"] as const;

export interface AuthenticatedUser {
  id: number;
  email: string;
  employeeId: string | null;
  firstName: string;
  lastName: string;
  role: UserRole;
  isActive: boolean;
  sessionTokenId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}
