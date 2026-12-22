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

const classInputSchema = z.object({
  subjectName: z.string().trim().min(1, "Subject name is required.").max(120),
  sectionId: z.coerce.number().int().positive().optional().nullable(),
  sectionName: z.string().trim().max(100).optional(),
  gradeLevel: z.coerce.number().int().min(1).max(12).optional(),
  academicYearId: z.coerce.number().int().positive().optional(),
  gradingProfileId: z.coerce.number().int().positive("Please select a grading weight profile."),
  track: z
    .string()
    .trim()
    .max(80)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  scheduleSummary: z
    .string()
    .trim()
    .max(191)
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

interface ClassRow extends RowDataPacket {
  id: number;
  teacher_id: number;
  academic_year_id: number;
  academic_year_label: string;
  grading_profile_id: number;
  grading_profile_code: string;
  ww_weight: string;
  pt_weight: string;
  qa_weight: string;
  section_id: number | null;
  section_name: string;
  grade_level: number;
  subject_name: string;
  track: string | null;
  schedule_summary: string | null;
  room: string | null;
  is_archived: number;
  student_count: number;
  created_at: string;
  updated_at: string;
}

function mapClass(row: ClassRow) {
  return {
    id: Number(row.id),
    teacherId: Number(row.teacher_id),
    academicYearId: Number(row.academic_year_id),
    academicYearLabel: row.academic_year_label,
    gradingProfileId: Number(row.grading_profile_id),
    gradingProfileCode: row.grading_profile_code,
    weights: {
      ww: Number(row.ww_weight),
      pt: Number(row.pt_weight),
      qa: Number(row.qa_weight),
    },
    sectionId: row.section_id ? Number(row.section_id) : null,
    sectionName: row.section_name,
    gradeLevel: Number(row.grade_level),
    subjectName: row.subject_name,
    track: row.track,
    scheduleSummary: row.schedule_summary,
    room: row.room,
    isArchived: Boolean(row.is_archived),
    studentCount: Number(row.student_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SELECT_CLASS_SQL = `
  SELECT c.id, c.teacher_id, c.academic_year_id, ay.label AS academic_year_label,
         c.grading_profile_id, gwp.code AS grading_profile_code,
         gwp.ww_weight, gwp.pt_weight, gwp.qa_weight,
         c.section_id, c.section_name, c.grade_level, c.subject_name,
         c.track, c.schedule_summary, c.room, c.is_archived,
         c.created_at, c.updated_at,
         COUNT(DISTINCT CASE
           WHEN cs.enrollment_status = 'ACTIVE' AND s.deleted_at IS NULL THEN cs.student_id
           ELSE NULL
         END) AS student_count
  FROM classes c
  INNER JOIN academic_years ay ON ay.id = c.academic_year_id
  INNER JOIN grading_weight_profiles gwp ON gwp.id = c.grading_profile_id
  LEFT JOIN class_students cs ON cs.class_id = c.id
  LEFT JOIN students s ON s.id = cs.student_id
`;

async function resolveAcademicYearId(provided?: number): Promise<number> {
  if (provided) {
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM academic_years WHERE id = ? LIMIT 1",
      [provided]
    );
    if (!rows[0]) throw new AppError(400, "Selected academic year does not exist.");
    return Number(rows[0].id);
  }
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT id FROM academic_years ORDER BY is_current DESC, start_date DESC LIMIT 1"
  );
  if (!rows[0]) throw new AppError(400, "No academic year configured in database.");
  return Number(rows[0].id);
}

router.get(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const teacherId = req.user!.id;
    const includeArchived = req.query.includeArchived === "true";

    const [rows] = await pool.execute<ClassRow[]>(
      `${SELECT_CLASS_SQL}
       WHERE c.teacher_id = ?
         AND c.deleted_at IS NULL
         ${includeArchived ? "" : "AND c.is_archived = FALSE"}
       GROUP BY c.id
       ORDER BY c.grade_level ASC, c.section_name ASC, c.subject_name ASC`,
      [teacherId]
    );

    res.status(200).json({ classes: rows.map(mapClass) });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req: Request, res: Response) => {
    const classId = parsePositiveIntParam(req.params.id, "class id");
    const [rows] = await pool.execute<ClassRow[]>(
      `${SELECT_CLASS_SQL}
       WHERE c.id = ? AND c.teacher_id = ? AND c.deleted_at IS NULL
       GROUP BY c.id
       LIMIT 1`,
      [classId, req.user!.id]
    );

    if (!rows[0]) {
      throw new AppError(404, "Class not found.");
    }
    res.status(200).json({ classItem: mapClass(rows[0]) });
  })
);

router.post(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const parsed = classInputSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "Validation failed.", parsed.error.flatten().fieldErrors);
    }

    const teacherId = req.user!.id;
    const data = parsed.data;
    const academicYearId = await resolveAcademicYearId(data.academicYearId);

    const [gpRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM grading_weight_profiles WHERE id = ? LIMIT 1",
      [data.gradingProfileId]
    );
    if (!gpRows[0]) {
      throw new AppError(400, "Selected grading weight profile does not exist.");
    }

    let sectionId: number | null = data.sectionId ?? null;
    let sectionName = data.sectionName?.trim() || "";
    let gradeLevel = data.gradeLevel ?? 0;
    let track = data.track ?? null;

    if (sectionId) {
      const [secRows] = await pool.execute<RowDataPacket[]>(
        "SELECT id, name, grade_level, track, academic_year_id FROM sections WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1",
        [sectionId, teacherId]
      );
      if (!secRows[0]) {
        throw new AppError(400, "Selected section not found.");
      }
      sectionName = String(secRows[0].name);
      gradeLevel = Number(secRows[0].grade_level);
      track = track ?? (secRows[0].track ? String(secRows[0].track) : null);
    }

    if (!sectionName) {
      throw new AppError(400, "Please select a section or provide a section name.");
    }
    if (!gradeLevel || gradeLevel < 1 || gradeLevel > 12) {
      throw new AppError(400, "Grade level must be between 1 and 12.");
    }

    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO classes
         (teacher_id, academic_year_id, grading_profile_id, section_id, section_name,
          grade_level, subject_name, track, schedule_summary, room, is_archived)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        teacherId,
        academicYearId,
        data.gradingProfileId,
        sectionId,
        sectionName,
        gradeLevel,
        data.subjectName,
        track,
        data.scheduleSummary ?? null,
        data.room ?? null,
        data.isArchived ? 1 : 0,
      ]
    );

    const [rows] = await pool.execute<ClassRow[]>(
      `${SELECT_CLASS_SQL} WHERE c.id = ? GROUP BY c.id LIMIT 1`,
      [result.insertId]
    );

    await logAuditEvent({
      actorUserId: teacherId,
      action: "CLASS_CREATED",
      entityType: "classes",
      entityId: result.insertId,
      newValues: { subjectName: data.subjectName, sectionName, gradeLevel, sectionId },
      req,
    });

    res.status(201).json({ classItem: mapClass(rows[0]) });
  })
);

router.put(
  "/:id",
  asyncHandler(async (req: Request, res: Response) => {
    const classId = parsePositiveIntParam(req.params.id, "class id");
    const parsed = classInputSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "Validation failed.", parsed.error.flatten().fieldErrors);
    }

    const teacherId = req.user!.id;
    const [existingRows] = await pool.execute<RowDataPacket[]>(
      "SELECT * FROM classes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1",
      [classId, teacherId]
    );
    const existing = existingRows[0];
    if (!existing) {
      throw new AppError(404, "Class not found.");
    }

    const data = parsed.data;
    const academicYearId = await resolveAcademicYearId(
      data.academicYearId ?? Number(existing.academic_year_id)
    );

    const [gpRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM grading_weight_profiles WHERE id = ? LIMIT 1",
      [data.gradingProfileId]
    );
    if (!gpRows[0]) {
      throw new AppError(400, "Selected grading weight profile does not exist.");
    }

    let sectionId: number | null =
      data.sectionId === undefined ? (existing.section_id ? Number(existing.section_id) : null) : data.sectionId;
    let sectionName = data.sectionName?.trim() || String(existing.section_name);
    let gradeLevel = data.gradeLevel ?? Number(existing.grade_level);
    let track = data.track ?? null;

    if (sectionId) {
      const [secRows] = await pool.execute<RowDataPacket[]>(
        "SELECT id, name, grade_level, track FROM sections WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1",
        [sectionId, teacherId]
      );
      if (!secRows[0]) {
        throw new AppError(400, "Selected section not found.");
      }
      sectionName = String(secRows[0].name);
      gradeLevel = Number(secRows[0].grade_level);
      track = track ?? (secRows[0].track ? String(secRows[0].track) : null);
    }

    await pool.execute(
      `UPDATE classes
       SET academic_year_id = ?, grading_profile_id = ?, section_id = ?, section_name = ?,
           grade_level = ?, subject_name = ?, track = ?, schedule_summary = ?, room = ?, is_archived = ?
       WHERE id = ? AND teacher_id = ?`,
      [
        academicYearId,
        data.gradingProfileId,
        sectionId,
        sectionName,
        gradeLevel,
        data.subjectName,
        track,
        data.scheduleSummary ?? null,
        data.room ?? null,
        data.isArchived ? 1 : 0,
        classId,
        teacherId,
      ]
    );

    const [rows] = await pool.execute<ClassRow[]>(
      `${SELECT_CLASS_SQL} WHERE c.id = ? GROUP BY c.id LIMIT 1`,
      [classId]
    );

    await logAuditEvent({
      actorUserId: teacherId,
      action: "CLASS_UPDATED",
      entityType: "classes",
      entityId: classId,
      oldValues: { subjectName: existing.subject_name, sectionName: existing.section_name },
      newValues: { subjectName: data.subjectName, sectionName },
      req,
    });

    res.status(200).json({ classItem: mapClass(rows[0]) });
  })
);

router.delete(
  "/:id",
  asyncHandler(async (req: Request, res: Response) => {
    const classId = parsePositiveIntParam(req.params.id, "class id");
    const teacherId = req.user!.id;

    const [existingRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id, subject_name, section_name FROM classes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1",
      [classId, teacherId]
    );
    if (!existingRows[0]) {
      throw new AppError(404, "Class not found.");
    }

    await pool.execute(
      "UPDATE classes SET deleted_at = NOW(), is_archived = TRUE WHERE id = ? AND teacher_id = ?",
      [classId, teacherId]
    );

    await logAuditEvent({
      actorUserId: teacherId,
      action: "CLASS_DELETED",
      entityType: "classes",
      entityId: classId,
      oldValues: {
        subjectName: existingRows[0].subject_name,
        sectionName: existingRows[0].section_name,
      },
      req,
    });

    res.status(200).json({ message: "Class removed successfully." });
  })
);

export default router;
