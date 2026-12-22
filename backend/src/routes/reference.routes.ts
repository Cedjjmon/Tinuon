import { Router, Request, Response } from "express";
import { RowDataPacket } from "mysql2/promise";
import { pool } from "../db/pool";
import { requireAuth, requireRoles } from "../middleware/auth";
import { ACTIVE_TEACHER_ROLES } from "../types/auth";
import { asyncHandler } from "../utils/http";

const router = Router();

router.use(requireAuth, requireRoles(...ACTIVE_TEACHER_ROLES));

interface AcademicYearRow extends RowDataPacket {
  id: number;
  label: string;
  start_date: string;
  end_date: string;
  is_current: number;
}

interface GradingProfileRow extends RowDataPacket {
  id: number;
  code: string;
  level_group: string;
  subject_category: string;
  ww_weight: string;
  pt_weight: string;
  qa_weight: string;
  is_system_default: number;
}

interface CountRow extends RowDataPacket {
  cnt: number;
}

router.get(
  "/reference/academic-years",
  asyncHandler(async (_req: Request, res: Response) => {
    const [rows] = await pool.execute<AcademicYearRow[]>(
      `SELECT id, label,
              DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
              is_current
       FROM academic_years
       ORDER BY is_current DESC, start_date DESC`
    );

    res.status(200).json({
      academicYears: rows.map((r) => ({
        id: Number(r.id),
        label: r.label,
        startDate: r.start_date,
        endDate: r.end_date,
        isCurrent: Boolean(r.is_current),
      })),
    });
  })
);

router.get(
  "/reference/grading-profiles",
  asyncHandler(async (_req: Request, res: Response) => {
    const [rows] = await pool.execute<GradingProfileRow[]>(
      `SELECT id, code, level_group, subject_category, ww_weight, pt_weight, qa_weight, is_system_default
       FROM grading_weight_profiles
       ORDER BY is_system_default DESC, level_group ASC, code ASC`
    );

    res.status(200).json({
      gradingProfiles: rows.map((r) => ({
        id: Number(r.id),
        code: r.code,
        levelGroup: r.level_group,
        subjectCategory: r.subject_category,
        wwWeight: Number(r.ww_weight),
        ptWeight: Number(r.pt_weight),
        qaWeight: Number(r.qa_weight),
        isSystemDefault: Boolean(r.is_system_default),
      })),
    });
  })
);

router.get(
  "/dashboard/summary",
  asyncHandler(async (req: Request, res: Response) => {
    const teacherId = req.user!.id;

    const [[sectionCount]] = await pool.execute<CountRow[]>(
      "SELECT COUNT(*) AS cnt FROM sections WHERE teacher_id = ? AND deleted_at IS NULL AND is_archived = FALSE",
      [teacherId]
    );
    const [[classCount]] = await pool.execute<CountRow[]>(
      "SELECT COUNT(*) AS cnt FROM classes WHERE teacher_id = ? AND deleted_at IS NULL AND is_archived = FALSE",
      [teacherId]
    );
    const [[studentCount]] = await pool.execute<CountRow[]>(
      `SELECT COUNT(DISTINCT cs.student_id) AS cnt
       FROM class_students cs
       INNER JOIN classes c ON c.id = cs.class_id
       INNER JOIN students s ON s.id = cs.student_id
       WHERE c.teacher_id = ? AND c.deleted_at IS NULL AND s.deleted_at IS NULL AND cs.enrollment_status = 'ACTIVE'`,
      [teacherId]
    );

    res.status(200).json({
      summary: {
        sectionsCount: Number(sectionCount?.cnt ?? 0),
        classesCount: Number(classCount?.cnt ?? 0),
        studentsCount: Number(studentCount?.cnt ?? 0),
      },
    });
  })
);

export default router;
