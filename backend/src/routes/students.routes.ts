import { parse } from "csv-parse/sync";
import { Router, Request, Response } from "express";
import multer from "multer";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { z } from "zod";
import { pool } from "../db/pool";
import { requireAuth, requireRoles } from "../middleware/auth";
import { ACTIVE_TEACHER_ROLES } from "../types/auth";
import { logAuditEvent } from "../utils/audit";
import { AppError, asyncHandler, parsePositiveIntParam } from "../utils/http";

const router = Router();
router.use(requireAuth, requireRoles(...ACTIVE_TEACHER_ROLES));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB CSV max
});

const studentSchema = z.object({
  lrn: z
    .string()
    .trim()
    .regex(/^\d{12}$/, "LRN must be exactly 12 digits."),
  firstName: z.string().trim().min(1, "First name is required.").max(100),
  middleName: z
    .string()
    .trim()
    .max(100)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  lastName: z.string().trim().min(1, "Last name is required.").max(100),
  suffix: z
    .string()
    .trim()
    .max(20)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  sex: z.enum(["M", "F"], { errorMap: () => ({ message: "Sex must be M or F." }) }),
  birthDate: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), {
      message: "Birth date must be YYYY-MM-DD.",
    })
    .transform((v) => (v && v.length > 0 ? v : null)),
  enrollmentStatus: z
    .enum(["ACTIVE", "TRANSFERRED_IN", "TRANSFERRED_OUT", "DROPPED"])
    .optional()
    .default("ACTIVE"),
  enrolledAt: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), {
      message: "Enrolled date must be YYYY-MM-DD.",
    }),
});

interface RosterRow extends RowDataPacket {
  id: number;
  lrn: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  suffix: string | null;
  sex: "M" | "F";
  birth_date: string | null;
  is_active: number;
  enrollment_id: number;
  class_id: number;
  enrollment_status: "ACTIVE" | "TRANSFERRED_IN" | "TRANSFERRED_OUT" | "DROPPED";
  enrolled_at: string;
  created_at: string;
  updated_at: string;
}

interface AllStudentRow extends RowDataPacket {
  id: number;
  lrn: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  suffix: string | null;
  sex: "M" | "F";
  birth_date: string | null;
  class_count: number;
}

function mapRosterRow(row: RosterRow) {
  return {
    id: Number(row.id),
    lrn: row.lrn,
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    suffix: row.suffix,
    sex: row.sex,
    birthDate: row.birth_date,
    isActive: Boolean(row.is_active),
    enrollmentId: Number(row.enrollment_id),
    classId: Number(row.class_id),
    enrollmentStatus: row.enrollment_status,
    enrolledAt: row.enrolled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

async function assertClassOwnedByTeacher(classId: number, teacherId: number): Promise<void> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT id FROM classes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1",
    [classId, teacherId]
  );
  if (!rows[0]) {
    throw new AppError(404, "Class not found.");
  }
}

function normalizeHeader(key: string): string {
  return key.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function pickField(record: Record<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    if (record[alias] !== undefined && record[alias] !== null) {
      return String(record[alias]).trim();
    }
  }
  return "";
}

function normalizeSex(raw: string): string {
  const upper = raw.trim().toUpperCase();
  if (upper === "MALE" || upper === "M") return "M";
  if (upper === "FEMALE" || upper === "F") return "F";
  return upper;
}

// List all students enrolled across the teacher's classes
router.get(
  "/students",
  asyncHandler(async (req: Request, res: Response) => {
    const teacherId = req.user!.id;
    const search = typeof req.query.q === "string" ? req.query.q.trim() : "";

    const params: (string | number)[] = [teacherId];
    let searchSql = "";
    if (search) {
      const like = `%${search}%`;
      searchSql = "AND (s.lrn LIKE ? OR s.first_name LIKE ? OR s.last_name LIKE ?)";
      params.push(like, like, like);
    }

    const [rows] = await pool.execute<AllStudentRow[]>(
      `SELECT s.id, s.lrn, s.first_name, s.middle_name, s.last_name, s.suffix, s.sex,
              DATE_FORMAT(s.birth_date, '%Y-%m-%d') AS birth_date,
              COUNT(DISTINCT cs.class_id) AS class_count
       FROM students s
       INNER JOIN class_students cs ON cs.student_id = s.id
       INNER JOIN classes c ON c.id = cs.class_id
       WHERE c.teacher_id = ? AND c.deleted_at IS NULL AND s.deleted_at IS NULL
       ${searchSql}
       GROUP BY s.id
       ORDER BY s.last_name ASC, s.first_name ASC`,
      params
    );

    res.status(200).json({
      students: rows.map((r) => ({
        id: Number(r.id),
        lrn: r.lrn,
        firstName: r.first_name,
        middleName: r.middle_name,
        lastName: r.last_name,
        suffix: r.suffix,
        sex: r.sex,
        birthDate: r.birth_date,
        classCount: Number(r.class_count ?? 0),
      })),
    });
  })
);

// List roster for a specific class
router.get(
  "/classes/:classId/students",
  asyncHandler(async (req: Request, res: Response) => {
    const classId = parsePositiveIntParam(req.params.classId, "class id");
    await assertClassOwnedByTeacher(classId, req.user!.id);

    const search = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const params: (string | number)[] = [classId];
    let searchSql = "";
    if (search) {
      const like = `%${search}%`;
      searchSql = "AND (s.lrn LIKE ? OR s.first_name LIKE ? OR s.last_name LIKE ?)";
      params.push(like, like, like);
    }

    const [rows] = await pool.execute<RosterRow[]>(
      `SELECT s.id, s.lrn, s.first_name, s.middle_name, s.last_name, s.suffix, s.sex,
              DATE_FORMAT(s.birth_date, '%Y-%m-%d') AS birth_date, s.is_active,
              cs.id AS enrollment_id, cs.class_id, cs.enrollment_status,
              DATE_FORMAT(cs.enrolled_at, '%Y-%m-%d') AS enrolled_at,
              s.created_at, s.updated_at
       FROM class_students cs
       INNER JOIN students s ON s.id = cs.student_id
       WHERE cs.class_id = ? AND s.deleted_at IS NULL
       ${searchSql}
       ORDER BY s.last_name ASC, s.first_name ASC`,
      params
    );

    res.status(200).json({ students: rows.map(mapRosterRow) });
  })
);

// Add a single student to a class (creates student or reuses existing by LRN)
router.post(
  "/classes/:classId/students",
  asyncHandler(async (req: Request, res: Response) => {
    const classId = parsePositiveIntParam(req.params.classId, "class id");
    const teacherId = req.user!.id;
    await assertClassOwnedByTeacher(classId, teacherId);

    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "Validation failed.", parsed.error.flatten().fieldErrors);
    }

    const data = parsed.data;
    const enrolledAt = data.enrolledAt || todayIsoDate();

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const [existingStudents] = await conn.execute<RowDataPacket[]>(
        "SELECT id FROM students WHERE lrn = ? LIMIT 1",
        [data.lrn]
      );

      let studentId: number;
      if (existingStudents[0]) {
        studentId = Number(existingStudents[0].id);
        await conn.execute(
          `UPDATE students
           SET first_name = ?, middle_name = ?, last_name = ?, suffix = ?, sex = ?,
               birth_date = ?, is_active = TRUE, deleted_at = NULL
           WHERE id = ?`,
          [
            data.firstName,
            data.middleName ?? null,
            data.lastName,
            data.suffix ?? null,
            data.sex,
            data.birthDate ?? null,
            studentId,
          ]
        );
      } else {
        const [insertResult] = await conn.execute<ResultSetHeader>(
          `INSERT INTO students (lrn, first_name, middle_name, last_name, suffix, sex, birth_date, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)`,
          [
            data.lrn,
            data.firstName,
            data.middleName ?? null,
            data.lastName,
            data.suffix ?? null,
            data.sex,
            data.birthDate ?? null,
          ]
        );
        studentId = insertResult.insertId;
      }

      const [existingEnroll] = await conn.execute<RowDataPacket[]>(
        "SELECT id FROM class_students WHERE class_id = ? AND student_id = ? LIMIT 1",
        [classId, studentId]
      );
      if (existingEnroll[0]) {
        throw new AppError(409, `Student with LRN ${data.lrn} is already enrolled in this class.`);
      }

      await conn.execute(
        `INSERT INTO class_students (class_id, student_id, enrollment_status, enrolled_at)
         VALUES (?, ?, ?, ?)`,
        [classId, studentId, data.enrollmentStatus, enrolledAt]
      );

      await conn.commit();

      const [rows] = await pool.execute<RosterRow[]>(
        `SELECT s.id, s.lrn, s.first_name, s.middle_name, s.last_name, s.suffix, s.sex,
                DATE_FORMAT(s.birth_date, '%Y-%m-%d') AS birth_date, s.is_active,
                cs.id AS enrollment_id, cs.class_id, cs.enrollment_status,
                DATE_FORMAT(cs.enrolled_at, '%Y-%m-%d') AS enrolled_at,
                s.created_at, s.updated_at
         FROM class_students cs
         INNER JOIN students s ON s.id = cs.student_id
         WHERE cs.class_id = ? AND cs.student_id = ?
         LIMIT 1`,
        [classId, studentId]
      );

      await logAuditEvent({
        actorUserId: teacherId,
        action: "STUDENT_ENROLLED",
        entityType: "class_students",
        entityId: Number(rows[0].enrollment_id),
        newValues: { classId, studentId, lrn: data.lrn },
        req,
      });

      res.status(201).json({ student: mapRosterRow(rows[0]) });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  })
);

// Update a student and enrollment status
router.put(
  "/classes/:classId/students/:studentId",
  asyncHandler(async (req: Request, res: Response) => {
    const classId = parsePositiveIntParam(req.params.classId, "class id");
    const studentId = parsePositiveIntParam(req.params.studentId, "student id");
    const teacherId = req.user!.id;
    await assertClassOwnedByTeacher(classId, teacherId);

    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "Validation failed.", parsed.error.flatten().fieldErrors);
    }

    const [enrollRows] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM class_students WHERE class_id = ? AND student_id = ? LIMIT 1",
      [classId, studentId]
    );
    if (!enrollRows[0]) {
      throw new AppError(404, "Student enrollment not found in this class.");
    }

    const data = parsed.data;
    const [dupLrn] = await pool.execute<RowDataPacket[]>(
      "SELECT id FROM students WHERE lrn = ? AND id <> ? LIMIT 1",
      [data.lrn, studentId]
    );
    if (dupLrn[0]) {
      throw new AppError(409, "Another student already uses this LRN.");
    }

    await pool.execute(
      `UPDATE students
       SET lrn = ?, first_name = ?, middle_name = ?, last_name = ?, suffix = ?, sex = ?, birth_date = ?
       WHERE id = ?`,
      [
        data.lrn,
        data.firstName,
        data.middleName ?? null,
        data.lastName,
        data.suffix ?? null,
        data.sex,
        data.birthDate ?? null,
        studentId,
      ]
    );

    await pool.execute(
      `UPDATE class_students
       SET enrollment_status = ?, enrolled_at = COALESCE(?, enrolled_at)
       WHERE class_id = ? AND student_id = ?`,
      [data.enrollmentStatus, data.enrolledAt ?? null, classId, studentId]
    );

    const [rows] = await pool.execute<RosterRow[]>(
      `SELECT s.id, s.lrn, s.first_name, s.middle_name, s.last_name, s.suffix, s.sex,
              DATE_FORMAT(s.birth_date, '%Y-%m-%d') AS birth_date, s.is_active,
              cs.id AS enrollment_id, cs.class_id, cs.enrollment_status,
              DATE_FORMAT(cs.enrolled_at, '%Y-%m-%d') AS enrolled_at,
              s.created_at, s.updated_at
       FROM class_students cs
       INNER JOIN students s ON s.id = cs.student_id
       WHERE cs.class_id = ? AND cs.student_id = ?
       LIMIT 1`,
      [classId, studentId]
    );

    await logAuditEvent({
      actorUserId: teacherId,
      action: "STUDENT_UPDATED",
      entityType: "students",
      entityId: studentId,
      newValues: { classId, lrn: data.lrn, enrollmentStatus: data.enrollmentStatus },
      req,
    });

    res.status(200).json({ student: mapRosterRow(rows[0]) });
  })
);

// Remove student enrollment from a class
router.delete(
  "/classes/:classId/students/:studentId",
  asyncHandler(async (req: Request, res: Response) => {
    const classId = parsePositiveIntParam(req.params.classId, "class id");
    const studentId = parsePositiveIntParam(req.params.studentId, "student id");
    const teacherId = req.user!.id;
    await assertClassOwnedByTeacher(classId, teacherId);

    const [result] = await pool.execute<ResultSetHeader>(
      "DELETE FROM class_students WHERE class_id = ? AND student_id = ?",
      [classId, studentId]
    );
    if (result.affectedRows === 0) {
      throw new AppError(404, "Student enrollment not found in this class.");
    }

    await logAuditEvent({
      actorUserId: teacherId,
      action: "STUDENT_UNENROLLED",
      entityType: "class_students",
      entityId: studentId,
      oldValues: { classId, studentId },
      req,
    });

    res.status(200).json({ message: "Student removed from class roster." });
  })
);

// CSV Import endpoint (accepts multipart file "file" OR JSON body { csv: string })
router.post(
  "/classes/:classId/students/import-csv",
  upload.single("file"),
  asyncHandler(async (req: Request, res: Response) => {
    const classId = parsePositiveIntParam(req.params.classId, "class id");
    const teacherId = req.user!.id;
    await assertClassOwnedByTeacher(classId, teacherId);

    let csvText = "";
    if (req.file) {
      csvText = req.file.buffer.toString("utf-8");
    } else if (typeof req.body?.csv === "string") {
      csvText = req.body.csv;
    }

    if (!csvText.trim()) {
      throw new AppError(400, "No CSV content provided.");
    }

    let rawRecords: Record<string, string>[];
    try {
      rawRecords = parse(csvText, {
        columns: (header: string[]) => header.map(normalizeHeader),
        skip_empty_lines: true,
        trim: true,
        bom: true,
        relax_column_count: true,
      }) as Record<string, string>[];
    } catch (err) {
      throw new AppError(
        400,
        `Invalid CSV format: ${err instanceof Error ? err.message : "Could not parse CSV."}`
      );
    }

    if (rawRecords.length === 0) {
      throw new AppError(400, "CSV file contains no student rows.");
    }

    let insertedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const errors: { row: number; lrn?: string; message: string }[] = [];
    const enrolledAt = todayIsoDate();

    const conn = await pool.getConnection();
    try {
      for (let i = 0; i < rawRecords.length; i++) {
        const rowNum = i + 2; // +1 for 1-index, +1 for header row
        const rec = rawRecords[i];

        const candidate = {
          lrn: pickField(rec, ["lrn", "learner_reference_number", "student_lrn"]),
          firstName: pickField(rec, ["first_name", "firstname", "given_name", "first"]),
          middleName: pickField(rec, ["middle_name", "middlename", "middle"]),
          lastName: pickField(rec, ["last_name", "lastname", "surname", "family_name", "last"]),
          suffix: pickField(rec, ["suffix", "ext", "extension"]),
          sex: normalizeSex(pickField(rec, ["sex", "gender"])),
          birthDate: pickField(rec, ["birth_date", "birthdate", "dob", "date_of_birth"]),
          enrollmentStatus:
            pickField(rec, ["enrollment_status", "status"]).toUpperCase() || "ACTIVE",
        };

        const parsed = studentSchema.safeParse(candidate);
        if (!parsed.success) {
          const issues = Object.entries(parsed.error.flatten().fieldErrors)
            .map(([field, msgs]) => `${field}: ${msgs?.join(", ")}`)
            .join("; ");
          errors.push({ row: rowNum, lrn: candidate.lrn || undefined, message: issues });
          skippedCount++;
          continue;
        }

        const data = parsed.data;
        try {
          await conn.beginTransaction();

          const [existingStudents] = await conn.execute<RowDataPacket[]>(
            "SELECT id FROM students WHERE lrn = ? LIMIT 1",
            [data.lrn]
          );

          let studentId: number;
          let existed = false;
          if (existingStudents[0]) {
            existed = true;
            studentId = Number(existingStudents[0].id);
            await conn.execute(
              `UPDATE students
               SET first_name = ?, middle_name = ?, last_name = ?, suffix = ?, sex = ?,
                   birth_date = COALESCE(?, birth_date), is_active = TRUE, deleted_at = NULL
               WHERE id = ?`,
              [
                data.firstName,
                data.middleName ?? null,
                data.lastName,
                data.suffix ?? null,
                data.sex,
                data.birthDate ?? null,
                studentId,
              ]
            );
          } else {
            const [resInsert] = await conn.execute<ResultSetHeader>(
              `INSERT INTO students (lrn, first_name, middle_name, last_name, suffix, sex, birth_date, is_active)
               VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)`,
              [
                data.lrn,
                data.firstName,
                data.middleName ?? null,
                data.lastName,
                data.suffix ?? null,
                data.sex,
                data.birthDate ?? null,
              ]
            );
            studentId = resInsert.insertId;
          }

          const [existingEnroll] = await conn.execute<RowDataPacket[]>(
            "SELECT id FROM class_students WHERE class_id = ? AND student_id = ? LIMIT 1",
            [classId, studentId]
          );

          if (existingEnroll[0]) {
            await conn.execute(
              "UPDATE class_students SET enrollment_status = ? WHERE id = ?",
              [data.enrollmentStatus, existingEnroll[0].id]
            );
            updatedCount++;
          } else {
            await conn.execute(
              `INSERT INTO class_students (class_id, student_id, enrollment_status, enrolled_at)
               VALUES (?, ?, ?, ?)`,
              [classId, studentId, data.enrollmentStatus, enrolledAt]
            );
            if (existed) {
              insertedCount++;
            } else {
              insertedCount++;
            }
          }

          await conn.commit();
        } catch (rowErr) {
          await conn.rollback();
          errors.push({
            row: rowNum,
            lrn: data.lrn,
            message: rowErr instanceof Error ? rowErr.message : "Database error on row.",
          });
          skippedCount++;
        }
      }
    } finally {
      conn.release();
    }

    await logAuditEvent({
      actorUserId: teacherId,
      action: "STUDENTS_CSV_IMPORTED",
      entityType: "classes",
      entityId: classId,
      newValues: {
        totalRows: rawRecords.length,
        insertedCount,
        updatedCount,
        skippedCount,
      },
      req,
    });

    res.status(200).json({
      summary: {
        totalRows: rawRecords.length,
        insertedCount,
        updatedCount,
        skippedCount,
      },
      errors,
    });
  })
);

export default router;
