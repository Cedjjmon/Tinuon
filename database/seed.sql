-- Tinuon Reference Seed Data (Phase 1)
-- Safe to run repeatedly (idempotent via INSERT ... ON DUPLICATE KEY UPDATE).

USE tinuon;

-- 1. Default Current Academic Year
INSERT INTO academic_years (label, start_date, end_date, is_current)
VALUES ('2026-2027', '2026-06-01', '2027-03-31', TRUE)
ON DUPLICATE KEY UPDATE
  start_date = VALUES(start_date),
  end_date = VALUES(end_date),
  is_current = VALUES(is_current);

SET @current_ay_id = (SELECT id FROM academic_years WHERE label = '2026-2027' LIMIT 1);

-- 2. Default Quarters for SY 2026-2027
INSERT INTO quarters (academic_year_id, quarter_number, name, start_date, end_date, is_locked)
VALUES
  (@current_ay_id, 1, '1st Quarter', '2026-06-01', '2026-08-14', FALSE),
  (@current_ay_id, 2, '2nd Quarter', '2026-08-17', '2026-10-30', FALSE),
  (@current_ay_id, 3, '3rd Quarter', '2026-11-02', '2027-01-22', FALSE),
  (@current_ay_id, 4, '4th Quarter', '2027-01-25', '2027-03-31', FALSE)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  start_date = VALUES(start_date),
  end_date = VALUES(end_date);

-- 3. DepEd Order No. 8, s. 2015 Default Grading Weight Profiles
INSERT INTO grading_weight_profiles (code, level_group, subject_category, ww_weight, pt_weight, qa_weight, is_system_default)
VALUES
  ('JHS_LANG_AP_ESP', 'GRADES_1_10', 'Languages (English, Filipino), Araling Panlipunan (AP), Edukasyon sa Pagpapakatao (EsP)', 30.00, 50.00, 20.00, TRUE),
  ('JHS_SCIENCE_MATH', 'GRADES_1_10', 'Science and Mathematics', 40.00, 40.00, 20.00, TRUE),
  ('JHS_MAPEH_EPP_TLE', 'GRADES_1_10', 'MAPEH, EPP, and TLE', 20.00, 60.00, 20.00, TRUE),
  ('SHS_CORE', 'GRADES_11_12', 'Senior High School Core Subjects', 25.00, 50.00, 25.00, TRUE),
  ('SHS_ACAD_OTHER', 'GRADES_11_12', 'Academic Track — All Other Subjects', 25.00, 45.00, 30.00, TRUE),
  ('SHS_ACAD_IMMERSION_RESEARCH', 'GRADES_11_12', 'Academic Track — Work Immersion / Research / Business Enterprise Simulation / Exhibit / Performance', 35.00, 40.00, 25.00, TRUE),
  ('SHS_TVL_SPORTS_ARTS_OTHER', 'GRADES_11_12', 'TVL / Sports / Arts and Design Track — All Other Subjects', 20.00, 60.00, 20.00, TRUE),
  ('SHS_TVL_SPORTS_ARTS_IMMERSION', 'GRADES_11_12', 'TVL / Sports / Arts and Design Track — Work Immersion / Research / Exhibit / Performance', 20.00, 60.00, 20.00, TRUE)
ON DUPLICATE KEY UPDATE
  level_group = VALUES(level_group),
  subject_category = VALUES(subject_category),
  ww_weight = VALUES(ww_weight),
  pt_weight = VALUES(pt_weight),
  qa_weight = VALUES(qa_weight),
  is_system_default = VALUES(is_system_default);
