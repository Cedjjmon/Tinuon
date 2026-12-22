import { Router, Request, Response } from "express";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { z } from "zod";
import { pool } from "../db/pool";
import { requireAuth, requireRoles } from "../middleware/auth";
import { ACTIVE_TEACHER_ROLES } from "../types/auth";
import { logAuditEvent } from "../utils/audit";
import { AppError, asyncHandler, parsePositiveIntParam } from "../utils/http";

const router = Router();
router.use(requireAuth, requireRoles(...ACTIVE_TEACHER_ROLES));

const sectionInputSchema = z.object({
  name: z.string().trim().min(1, "Section name is required.").max(100),
  gradeLevel: z.coerce.number().int().min(1, "Grade level must be 1–12.").max(12, "Grade level must be 1–12."),
  academicYearId: z.coerce.number().int().positive().optional(),
  track: z
    .string()
    .trim()
    .max(80)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  adviserName: z
    .string()
    .trim()
    .max(150)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  room: z
    .string()
    .trim()
    .max(64)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  isArchived: z.boolean().optional().default(false),
});

interface SectionRow extends RowDataPacket {
  id: number;
  teacher_id: number;
  academic_year_id: number;
  academic_year_label: string;
  name: string;
  grade_level: number;
  track: string | null;
  adviser_name: string | null;
  room: string | null;
  is_archived: number;
  class_count: number;
  created_at: string;
  updated_at: string;
}

function mapSection(row: SectionRow) {
  return {
    id: Number(row.id),
    teacherId: Number(row.teacher_id),
    academicYearId: Number(row.academic_year_id),
    academicYearLabel: row.academic_year_label,
    name: row.name,
    gradeLevel: Number(row.grade_level),
    track: row.track,
    adviserName: row.adviser_name,
    room: row.room,
    isArchived: Boolean(row.is_archived),
    classCount: Number(row.class_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function resolveAcademicYearId(provided?: number): Promise<number> {
  if (provided) {
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM academic_years WHERE id = ? LIMIT 1",
      [provided]
    );
    if (!rows[0]) {
      throw new AppError(400, "Selected academic year does not exist.");
    }
    return Number(rows[0].id);
  }
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT id FROM academic_years ORDER BY is_current DESC, start_date DESC LIMIT 1"
  );
  if (!rows[0]) {
    throw new AppError(400, "No academic year configured in database.");
  }
  return Number(rows[0].id);
}

router.get(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const teacherId = req.user!.id;
    const includeArchived = req.query.includeArchived === "true";

    const [rows] = await pool.execute<SectionRow[]>(
      `SELECT s.id, s.teacher_id, s.academic_year_id, ay.label AS academic_year_label,
              s.name, s.grade_level, s.track, s.adviser_name, s.room, s.is_archived,
              s.created_at, s.updated_at,
              COUNT(DISTINCT CASE WHEN c.deleted_at IS NULL THEN c.id ELSE NULL END) AS class_count
       FROM sections s
       INNER JOIN academic_years ay ON ay.id = s.academic_year_id
       LEFT JOIN classes c ON c.section_id = s.id
       WHERE s.teacher_id = ?
         AND s.deleted_at IS NULL
         ${includeArchived ? "" : "AND s.is_archived = FALSE"}
       GROUP BY s.id
       ORDER BY s.grade_level ASC, s.name ASC`,
      [teacherId]
    );

    res.status(200).json({ sections: rows.map(mapSection) });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req: Request, res: Response) => {
    const sectionId = parsePositiveIntParam(req.params.id, "section id");
    const [rows] = await pool.execute<SectionRow[]>(
      `SELECT s.id, s.teacher_id, s.academic_year_id, ay.label AS academic_year_label,
              s.name, s.grade_level, s.track, s.adviser_name, s.room, s.is_archived,
              s.created_at, s.updated_at,
              COUNT(DISTINCT CASE WHEN c.deleted_at IS NULL THEN c.id ELSE NULL END) AS class_count
       FROM sections s
       INNER JOIN academic_years ay ON ay.id = s.academic_year_id
       LEFT JOIN classes c ON c.section_id = s.id
       WHERE s.id = ? AND s.teacher_id = ? AND s.deleted_at IS NULL
       GROUP BY s.id
       LIMIT 1`,
      [sectionId, req.user!.id]
    );

    if (!rows[0]) {
      throw new AppError(404, "Section not found.");
    }
    res.status(200).json({ section: mapSection(rows[0]) });
  })
);

router.post(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const parsed = sectionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "Validation failed.", parsed.error.flatten().fieldErrors);
    }

    const teacherId = req.user!.id;
    const data = parsed.data;
    const academicYearId = await resolveAcademicYearId(data.academicYearId);

    const [dup] = await pool.execute<RowDataPacket[]>(
      `SELECT id FROM sections
       WHERE teacher_id = ? AND academic_year_id = ? AND name = ? AND deleted_at IS NULL
       LIMIT 1`,
      [teacherId, academicYearId, data.name]
    );
    if (dup.length > 0) {
      throw new AppError(409, "A section with this name already exists for the selected school year.");
    }

    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO sections (teacher_id, academic_year_id, name, grade_level, track, adviser_name, room, is_archived)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        teacherId,
        academicYearId,
        data.name,
        data.gradeLevel,
        data.track ?? null,
        data.adviserName ?? null,
        data.room ?? null,
        data.isArchived ? 1 : 0,
      ]
    );

    const [rows] = await pool.execute<SectionRow[]>(
      `SELECT s.id, s.teacher_id, s.academic_year_id, ay.label AS academic_year_label,
              s.name, s.grade_level, s.track, s.adviser_name, s.room, s.is_archived,
              s.created_at, s.updated_at, 0 AS class_count
       FROM sections s
       INNER JOIN academic_years ay ON ay.id = s.academic_year_id
       WHERE s.id = ? LIMIT 1`,
      [result.insertId]
    );

    await logAuditEvent({
      actorUserId: teacherId,
      action: "SECTION_CREATED",
      entityType: "sections",
      entityId: result.insertId,
      newValues: { name: data.name, gradeLevel: data.gradeLevel, academicYearId },
      req,
    });

    res.status(201).json({ section: mapSection(rows[0]) });
  })
);

router.put(
  "/:id",
  asyncHandler(async (req: Request, res: Response) => {
    const sectionId = parsePositiveIntParam(req.params.id, "section id");
    const parsed = sectionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "Validation failed.", parsed.error.flatten().fieldErrors);
    }

    const teacherId = req.user!.id;
    const [existingRows] = await pool.execute<RowDataPacket[]>(
      "SELECT * FROM sections WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1",
      [sectionId, teacherId]
    );
    const existing = existingRows[0];
    if (!existing) {
      throw new AppError(404, "Section not found.");
    }

    const data = parsed.data;
    const academicYearId = await resolveAcademicYearId(data.academicYearId ?? Number(existing.academic_year_id));

    const [dup] = await pool.execute<RowDataPacket[]>(
      `SELECT id FROM sections
       WHERE teacher_id = ? AND academic_year_id = ? AND name = ? AND id <> ? AND deleted_at IS NULL
       LIMIT 1`,
      [teacherId, academicYearId, data.name, sectionId]
    );
    if (dup.length > 0) {
      throw new AppError(409, "Another section with this name already exists for the selected school year.");
    }

    await pool.execute(
      `UPDATE sections
       SET academic_year_id = ?, name = ?, grade_level = ?, track = ?, adviser_name = ?, room = ?, is_archived = ?
       WHERE id = ? AND teacher_id = ?`,
      [
        academicYearId,
        data.name,
        data.gradeLevel,
        data.track ?? null,
        data.adviserName ?? null,
        data.room ?? null,
        data.isArchived ? 1 : 0,
        sectionId,
        teacherId,
      ]
    );

    // Keep denormalized section_name synced on linked classes
    await pool.execute(
      `UPDATE classes
       SET section_name = ?, grade_level = ?
       WHERE section_id = ? AND teacher_id = ? AND deleted_at IS NULL`,
      [data.name, data.gradeLevel, sectionId, teacherId]
    );

    const [rows] = await pool.execute<SectionRow[]>(
      `SELECT s.id, s.teacher_id, s.academic_year_id, ay.label AS academic_year_label,
              s.name, s.grade_level, s.track, s.adviser_name, s.room, s.is_archived,
              s.created_at, s.updated_at,
              COUNT(DISTINCT CASE WHEN c.deleted_at IS NULL THEN c.id ELSE NULL END) AS class_count
       FROM sections s
       INNER JOIN academic_years ay ON ay.id = s.academic_year_id
       LEFT JOIN classes c ON c.section_id = s.id
       WHERE s.id = ?
       GROUP BY s.id
       LIMIT 1`,
      [sectionId]
    );

    await logAuditEvent({
      actorUserId: teacherId,
      action: "SECTION_UPDATED",
      entityType: "sections",
      entityId: sectionId,
      oldValues: { name: existing.name, gradeLevel: existing.grade_level },
      newValues: { name: data.name, gradeLevel: data.gradeLevel },
      req,
    });

    res.status(200).json({ section: mapSection(rows[0]) });
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req: Request, res: Response) => {
    const sectionId = parsePositiveIntParam(req.params.id, "section id");
    const teacherId = req.user!.id;

    const [existingRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id, name FROM sections WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1",
      [sectionId, teacherId]
    );
    if (!existingRows[0]) {
      throw new AppError(404, "Section not found.");
    }

    await pool.execute(
      "UPDATE sections SET deleted_at = NOW(), is_archived = TRUE WHERE id = ? AND teacher_id = ?",
      [sectionId, teacherId]
    );

    await logAuditEvent({
      actorUserId: teacherId,
      action: "SECTION_DELETED",
      entityType: "sections",
      entityId: sectionId,
      oldValues: { name: existingRows[0].name },
      req,
    });

    res.status(200).json({ message: "Section removed successfully." });
  })
);

export default router;
