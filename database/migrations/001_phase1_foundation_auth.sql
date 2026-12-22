-- Migration 001: Phase 1 Foundation & Authentication
-- For upgrading an existing Phase 0 database to Phase 1.

USE tinuon;

-- 1. Extend users.role to include PARENT and STUDENT role hooks
ALTER TABLE users
  MODIFY COLUMN role ENUM('TEACHER', 'ADVISER', 'ADMIN', 'PARENT', 'STUDENT') NOT NULL DEFAULT 'TEACHER';

-- 2. Add user_sessions table for revocable JWT session tracking
CREATE TABLE IF NOT EXISTS user_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  token_id CHAR(36) NOT NULL,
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

-- 3. Add normalized sections table
CREATE TABLE IF NOT EXISTS sections (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  teacher_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  grade_level TINYINT UNSIGNED NOT NULL,
  track VARCHAR(80) NULL,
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

-- 4. Link classes.section_id to sections.id (nullable for backward compatibility)
ALTER TABLE classes
  ADD COLUMN IF NOT EXISTS section_id BIGINT UNSIGNED NULL AFTER grading_profile_id;

-- Add index and FK only if they don't exist
SET @fk_exists = (
  SELECT COUNT(*) FROM information_schema.table_constraints
  WHERE constraint_schema = DATABASE()
    AND table_name = 'classes'
    AND constraint_name = 'fk_classes_section'
);
SET @sql_fk = IF(
  @fk_exists = 0,
  'ALTER TABLE classes ADD KEY idx_classes_section (section_id), ADD CONSTRAINT fk_classes_section FOREIGN KEY (section_id) REFERENCES sections (id) ON DELETE SET NULL ON UPDATE CASCADE',
  'SELECT 1'
);
PREPARE stmt FROM @sql_fk;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
