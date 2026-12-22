-- Tinuon MySQL 8.0 Schema (Phase 0 Finalized DDL)
-- Character set: utf8mb4 / Engine: InnoDB
-- Conventions:
--   - All tables include audit timestamps (created_at, updated_at).
--   - Core academic tables are strictly isolated from Meta/Messenger notification tables.
--   - All queries in application code must use parameterized statements.

CREATE DATABASE IF NOT EXISTS tinuon
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE tinuon;

-- ============================================================================
-- 1. CORE IDENTITY & SCHOOL STRUCTURE
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(191) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  employee_id VARCHAR(64) NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  role ENUM('TEACHER', 'ADVISER', 'ADMIN', 'PARENT', 'STUDENT') NOT NULL DEFAULT 'TEACHER',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_employee_id (employee_id),
  KEY idx_users_role_active (role, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  token_id CHAR(36) NOT NULL, -- JWT jti (UUID v4) for revocation/session control
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  ip_address VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_sessions_token_id (token_id),
  KEY idx_user_sessions_user_active (user_id, revoked_at, expires_at),
  CONSTRAINT fk_user_sessions_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS academic_years (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  label VARCHAR(32) NOT NULL, -- e.g. '2026-2027'
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_academic_years_label (label),
  CONSTRAINT chk_academic_year_dates CHECK (end_date > start_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quarters (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  quarter_number TINYINT UNSIGNED NOT NULL, -- 1..4
  name VARCHAR(32) NOT NULL, -- e.g. '1st Quarter'
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_quarters_year_num (academic_year_id, quarter_number),
  CONSTRAINT fk_quarters_academic_year
    FOREIGN KEY (academic_year_id) REFERENCES academic_years (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_quarter_number CHECK (quarter_number BETWEEN 1 AND 4),
  CONSTRAINT chk_quarter_dates CHECK (end_date >= start_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS grading_weight_profiles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(64) NOT NULL, -- e.g. 'JHS_SCIENCE_MATH'
  level_group ENUM('GRADES_1_10', 'GRADES_11_12', 'CUSTOM') NOT NULL,
  subject_category VARCHAR(191) NOT NULL,
  ww_weight DECIMAL(5,2) NOT NULL,
  pt_weight DECIMAL(5,2) NOT NULL,
  qa_weight DECIMAL(5,2) NOT NULL,
  is_system_default BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_grading_profile_code (code),
  CONSTRAINT fk_grading_profile_creator
    FOREIGN KEY (created_by_user_id) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_weights_non_negative
    CHECK (ww_weight >= 0 AND pt_weight >= 0 AND qa_weight >= 0),
  CONSTRAINT chk_weights_sum_100
    CHECK ((ww_weight + pt_weight + qa_weight) = 100.00)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sections (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  teacher_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL, -- e.g. 'Grade 10 - Rizal'
  grade_level TINYINT UNSIGNED NOT NULL, -- 1..12
  track VARCHAR(80) NULL, -- e.g. 'STEM', 'TVL', NULL for JHS/Elem
  adviser_name VARCHAR(150) NULL,
  room VARCHAR(64) NULL,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sections_teacher_year_name (teacher_id, academic_year_id, name),
  KEY idx_sections_teacher_year (teacher_id, academic_year_id),
  CONSTRAINT fk_sections_teacher
    FOREIGN KEY (teacher_id) REFERENCES users (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_sections_academic_year
    FOREIGN KEY (academic_year_id) REFERENCES academic_years (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_sections_grade_level CHECK (grade_level BETWEEN 1 AND 12)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS classes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  teacher_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  grading_profile_id BIGINT UNSIGNED NOT NULL,
  section_id BIGINT UNSIGNED NULL,
  section_name VARCHAR(100) NOT NULL, -- e.g. 'Grade 10 - Rizal'
  grade_level TINYINT UNSIGNED NOT NULL, -- 1..12
  subject_name VARCHAR(120) NOT NULL, -- e.g. 'Mathematics 10'
  track VARCHAR(80) NULL, -- e.g. 'STEM', 'TVL', NULL for JHS/Elem
  schedule_summary VARCHAR(191) NULL, -- e.g. 'MWF 08:00-09:00'
  room VARCHAR(64) NULL,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_classes_teacher_year (teacher_id, academic_year_id),
  KEY idx_classes_grading_profile (grading_profile_id),
  KEY idx_classes_section (section_id),
  CONSTRAINT fk_classes_teacher
    FOREIGN KEY (teacher_id) REFERENCES users (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_classes_academic_year
    FOREIGN KEY (academic_year_id) REFERENCES academic_years (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_classes_grading_profile
    FOREIGN KEY (grading_profile_id) REFERENCES grading_weight_profiles (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_classes_section
    FOREIGN KEY (section_id) REFERENCES sections (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_classes_grade_level CHECK (grade_level BETWEEN 1 AND 12)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 2. STUDENTS, PARENTS & ENROLLMENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS students (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  lrn CHAR(12) NOT NULL, -- DepEd 12-digit Learner Reference Number
  first_name VARCHAR(100) NOT NULL,
  middle_name VARCHAR(100) NULL,
  last_name VARCHAR(100) NOT NULL,
  suffix VARCHAR(20) NULL,
  sex ENUM('M', 'F') NOT NULL,
  birth_date DATE NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_students_lrn (lrn),
  KEY idx_students_name (last_name, first_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS class_students (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  enrollment_status ENUM('ACTIVE', 'TRANSFERRED_IN', 'TRANSFERRED_OUT', 'DROPPED') NOT NULL DEFAULT 'ACTIVE',
  enrolled_at DATE NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_class_student (class_id, student_id),
  KEY idx_class_students_student (student_id),
  CONSTRAINT fk_class_students_class
    FOREIGN KEY (class_id) REFERENCES classes (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_class_students_student
    FOREIGN KEY (student_id) REFERENCES students (id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS parents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  relationship_label VARCHAR(50) NULL, -- e.g. 'Mother', 'Father', 'Guardian'
  email VARCHAR(191) NULL,
  phone_e164 VARCHAR(20) NULL, -- e.g. '+639171234567' for Semaphore SMS fallback
  messenger_psid VARCHAR(128) NULL, -- Meta Page-Scoped ID (isolated integration field)
  messenger_opt_in_status ENUM('PENDING', 'OPTED_IN', 'OPTED_OUT', 'REVOKED') NOT NULL DEFAULT 'PENDING',
  messenger_opt_in_at DATETIME NULL,
  preferred_channel ENUM('MESSENGER', 'EMAIL', 'SMS', 'NONE') NOT NULL DEFAULT 'EMAIL',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_parents_messenger_psid (messenger_psid),
  KEY idx_parents_email (email),
  KEY idx_parents_phone (phone_e164),
  KEY idx_parents_opt_in (messenger_opt_in_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS student_parents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  parent_id BIGINT UNSIGNED NOT NULL,
  relationship VARCHAR(50) NOT NULL DEFAULT 'Guardian',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_student_parent (student_id, parent_id),
  KEY idx_student_parents_parent (parent_id),
  CONSTRAINT fk_student_parents_student
    FOREIGN KEY (student_id) REFERENCES students (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_student_parents_parent
    FOREIGN KEY (parent_id) REFERENCES parents (id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 3. CORE ACADEMIC DOMAIN (ATTENDANCE, SCORE SHEETS, CLASS RECORDS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS attendance_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  attendance_date DATE NOT NULL,
  status ENUM('PRESENT', 'ABSENT', 'LATE', 'EXCUSED') NOT NULL,
  remarks VARCHAR(255) NULL,
  recorded_by_user_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_attendance_class_student_date (class_id, student_id, attendance_date),
  KEY idx_attendance_class_date (class_id, attendance_date),
  KEY idx_attendance_student_status (student_id, status),
  CONSTRAINT fk_attendance_class
    FOREIGN KEY (class_id) REFERENCES classes (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_attendance_student
    FOREIGN KEY (student_id) REFERENCES students (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_attendance_recorded_by
    FOREIGN KEY (recorded_by_user_id) REFERENCES users (id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS assessments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id BIGINT UNSIGNED NOT NULL,
  quarter_id BIGINT UNSIGNED NOT NULL,
  component ENUM('WW', 'PT', 'QA') NOT NULL,
  title VARCHAR(150) NOT NULL, -- e.g. 'Quiz 1: Linear Equations'
  description TEXT NULL,
  max_score DECIMAL(7,2) NOT NULL,
  assessment_date DATE NULL,
  sequence_order SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  created_by_user_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_assessments_class_quarter_comp (class_id, quarter_id, component),
  CONSTRAINT fk_assessments_class
    FOREIGN KEY (class_id) REFERENCES classes (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_assessments_quarter
    FOREIGN KEY (quarter_id) REFERENCES quarters (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_assessments_created_by
    FOREIGN KEY (created_by_user_id) REFERENCES users (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_assessment_max_score CHECK (max_score > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS assessment_scores (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  assessment_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  score DECIMAL(7,2) NULL, -- NULL when missing/ungraded
  is_missing BOOLEAN NOT NULL DEFAULT FALSE,
  remarks VARCHAR(255) NULL,
  graded_by_user_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_assessment_student (assessment_id, student_id),
  KEY idx_scores_student (student_id),
  CONSTRAINT fk_scores_assessment
    FOREIGN KEY (assessment_id) REFERENCES assessments (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_scores_student
    FOREIGN KEY (student_id) REFERENCES students (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_scores_graded_by
    FOREIGN KEY (graded_by_user_id) REFERENCES users (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_score_non_negative CHECK (score IS NULL OR score >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS class_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  quarter_id BIGINT UNSIGNED NOT NULL,
  ww_raw_total DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  ww_hps_total DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  ww_ps DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  ww_ws DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  pt_raw_total DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  pt_hps_total DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  pt_ps DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  pt_ws DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  qa_raw_total DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  qa_hps_total DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  qa_ps DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  qa_ws DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  initial_grade DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  transmuted_grade TINYINT UNSIGNED NOT NULL DEFAULT 60,
  remarks ENUM('PASSED', 'FAILED', 'INC') NOT NULL DEFAULT 'INC',
  computation_version VARCHAR(32) NOT NULL DEFAULT 'DepEd-DO8-2015-v1',
  computed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_class_record_unique (class_id, student_id, quarter_id),
  KEY idx_class_records_quarter (quarter_id, transmuted_grade),
  CONSTRAINT fk_class_records_class
    FOREIGN KEY (class_id) REFERENCES classes (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_class_records_student
    FOREIGN KEY (student_id) REFERENCES students (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_class_records_quarter
    FOREIGN KEY (quarter_id) REFERENCES quarters (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_transmuted_grade_range CHECK (transmuted_grade BETWEEN 60 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 4. TEACHER PRODUCTIVITY (REMINDERS / DAILY AGENDA)
-- ============================================================================

CREATE TABLE IF NOT EXISTS reminders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  class_id BIGINT UNSIGNED NULL,
  title VARCHAR(180) NOT NULL,
  notes TEXT NULL,
  due_at DATETIME NOT NULL,
  priority ENUM('LOW', 'MEDIUM', 'HIGH') NOT NULL DEFAULT 'MEDIUM',
  status ENUM('PENDING', 'COMPLETED', 'DISMISSED') NOT NULL DEFAULT 'PENDING',
  completed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_reminders_user_due_status (user_id, status, due_at),
  CONSTRAINT fk_reminders_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_reminders_class
    FOREIGN KEY (class_id) REFERENCES classes (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 5. ISOLATED NOTIFICATION SUBSYSTEM (META MESSENGER / EMAIL / SMS FALLBACK)
--    Core Attendance & Class Records must NEVER block on this subsystem.
-- ============================================================================

CREATE TABLE IF NOT EXISTS notification_outbox (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_type ENUM('ABSENCE_ALERT', 'LATE_ALERT', 'GRADE_SUMMARY', 'MANUAL_MESSAGE') NOT NULL,
  source_entity_type VARCHAR(64) NULL, -- e.g. 'attendance_records'
  source_entity_id BIGINT UNSIGNED NULL,
  student_id BIGINT UNSIGNED NULL,
  parent_id BIGINT UNSIGNED NOT NULL,
  channel ENUM('MESSENGER', 'EMAIL', 'SMS') NOT NULL,
  provider ENUM('META_GRAPH', 'NODEMAILER', 'SEMAPHORE') NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL,
  payload JSON NOT NULL,
  status ENUM('PENDING', 'QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'SKIPPED') NOT NULL DEFAULT 'PENDING',
  attempt_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_retry_at DATETIME NULL,
  external_message_id VARCHAR(191) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_notification_idempotency (idempotency_key),
  KEY idx_notification_status_retry (status, next_retry_at),
  KEY idx_notification_parent (parent_id),
  CONSTRAINT fk_notification_outbox_student
    FOREIGN KEY (student_id) REFERENCES students (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_notification_outbox_parent
    FOREIGN KEY (parent_id) REFERENCES parents (id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  outbox_id BIGINT UNSIGNED NOT NULL,
  provider ENUM('META_GRAPH', 'NODEMAILER', 'SEMAPHORE') NOT NULL,
  http_status SMALLINT UNSIGNED NULL,
  provider_status VARCHAR(64) NULL,
  error_code VARCHAR(64) NULL,
  error_message VARCHAR(500) NULL,
  response_metadata JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notification_logs_outbox (outbox_id),
  CONSTRAINT fk_notification_logs_outbox
    FOREIGN KEY (outbox_id) REFERENCES notification_outbox (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 6. SYSTEM AUDIT LOG
-- ============================================================================

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_user_id BIGINT UNSIGNED NULL,
  action VARCHAR(100) NOT NULL, -- e.g. 'ATTENDANCE_UPSERT', 'SCORE_UPDATED', 'WEIGHT_PROFILE_CHANGED'
  entity_type VARCHAR(64) NOT NULL,
  entity_id BIGINT UNSIGNED NULL,
  old_values JSON NULL,
  new_values JSON NULL,
  ip_address VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_entity (entity_type, entity_id),
  KEY idx_audit_actor_time (actor_user_id, created_at),
  CONSTRAINT fk_audit_logs_actor
    FOREIGN KEY (actor_user_id) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
