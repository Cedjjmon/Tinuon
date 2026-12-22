# Tinuon — MySQL ERD & Schema Design

Canonical DDL: [`database/schema.sql`](../database/schema.sql)  
Target engine: **MySQL 8.0 (`InnoDB`, `utf8mb4_unicode_ci`)**

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ classes : "teaches"
    users ||--o{ grading_weight_profiles : "creates_custom"
    users ||--o{ attendance_records : "records"
    users ||--o{ assessments : "creates"
    users ||--o{ assessment_scores : "grades"
    users ||--o{ reminders : "owns"
    users ||--o{ audit_logs : "triggers"

    academic_years ||--|{ quarters : "contains"
    academic_years ||--o{ classes : "scopes"
    grading_weight_profiles ||--o{ classes : "configures"

    classes ||--o{ class_students : "enrolls"
    students ||--o{ class_students : "attends"
    students ||--o{ student_parents : "linked_to"
    parents ||--o{ student_parents : "guardian_of"

    classes ||--o{ attendance_records : "tracks"
    students ||--o{ attendance_records : "has"

    classes ||--o{ assessments : "defines"
    quarters ||--o{ assessments : "groups"
    assessments ||--o{ assessment_scores : "scores"
    students ||--o{ assessment_scores : "receives"

    classes ||--o{ class_records : "computes"
    students ||--o{ class_records : "earns"
    quarters ||--o{ class_records : "summarizes"

    classes ||--o{ reminders : "optional_context"

    parents ||--o{ notification_outbox : "receives"
    students ||--o{ notification_outbox : "subject_of"
    notification_outbox ||--o{ notification_logs : "records_attempts"

    users {
        bigint id PK
        varchar email UK
        varchar password_hash
        varchar employee_id UK
        varchar first_name
        varchar last_name
        enum role
        boolean is_active
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    academic_years {
        bigint id PK
        varchar label UK
        date start_date
        date end_date
        boolean is_current
    }

    quarters {
        bigint id PK
        bigint academic_year_id FK
        tinyint quarter_number
        varchar name
        boolean is_locked
    }

    grading_weight_profiles {
        bigint id PK
        varchar code UK
        enum level_group
        varchar subject_category
        decimal ww_weight
        decimal pt_weight
        decimal qa_weight
        boolean is_system_default
    }

    classes {
        bigint id PK
        bigint teacher_id FK
        bigint academic_year_id FK
        bigint grading_profile_id FK
        varchar section_name
        tinyint grade_level
        varchar subject_name
        varchar track
    }

    students {
        bigint id PK
        char lrn UK
        varchar first_name
        varchar last_name
        enum sex
        boolean is_active
    }

    class_students {
        bigint id PK
        bigint class_id FK
        bigint student_id FK
        enum enrollment_status
        date enrolled_at
    }

    parents {
        bigint id PK
        varchar first_name
        varchar last_name
        varchar email
        varchar phone_e164
        varchar messenger_psid UK
        enum messenger_opt_in_status
        datetime messenger_opt_in_at
        enum preferred_channel
    }

    student_parents {
        bigint id PK
        bigint student_id FK
        bigint parent_id FK
        varchar relationship
        boolean is_primary
    }

    attendance_records {
        bigint id PK
        bigint class_id FK
        bigint student_id FK
        date attendance_date
        enum status
        bigint recorded_by_user_id FK
    }

    assessments {
        bigint id PK
        bigint class_id FK
        bigint quarter_id FK
        enum component
        varchar title
        decimal max_score
        date assessment_date
    }

    assessment_scores {
        bigint id PK
        bigint assessment_id FK
        bigint student_id FK
        decimal score
        boolean is_missing
        bigint graded_by_user_id FK
    }

    class_records {
        bigint id PK
        bigint class_id FK
        bigint student_id FK
        bigint quarter_id FK
        decimal ww_ws
        decimal pt_ws
        decimal qa_ws
        decimal initial_grade
        tinyint transmuted_grade
        enum remarks
    }

    reminders {
        bigint id PK
        bigint user_id FK
        bigint class_id FK
        varchar title
        datetime due_at
        enum priority
        enum status
    }

    notification_outbox {
        bigint id PK
        enum event_type
        bigint student_id FK
        bigint parent_id FK
        enum channel
        enum provider
        varchar idempotency_key UK
        json payload
        enum status
        tinyint attempt_count
    }

    notification_logs {
        bigint id PK
        bigint outbox_id FK
        enum provider
        smallint http_status
        varchar error_code
        datetime created_at
    }

    audit_logs {
        bigint id PK
        bigint actor_user_id FK
        varchar action
        varchar entity_type
        bigint entity_id
        json old_values
        json new_values
        datetime created_at
    }
```

## 2. Table Groups & Isolation Boundary

| Domain Group | Tables | Notes |
| --- | --- | --- |
| Identity & School Structure | `users`, `academic_years`, `quarters`, `grading_weight_profiles`, `classes` | Core academic configuration; `CHECK` constraint enforces `WW + PT + QA = 100.00`. |
| Roster & Guardians | `students`, `class_students`, `parents`, `student_parents` | `parents` stores `messenger_psid` and `messenger_opt_in_status` (`PENDING`, `OPTED_IN`, `OPTED_OUT`, `REVOKED`) plus `email` / `phone_e164` for fallback. |
| Core Academic | `attendance_records`, `assessments`, `assessment_scores`, `class_records` | Strictly **zero runtime dependency** on Meta Graph API, Nodemailer, or Semaphore. |
| Productivity | `reminders` | Daily agenda and teacher reminders tied to `users` (optional `class_id`). |
| Isolated Notification Subsystem | `notification_outbox`, `notification_logs` | Decoupled outbox pattern with `idempotency_key`. If Meta App Review is pending or Messenger fails, fallback (`EMAIL` / `SMS`) runs asynchronously without blocking Attendance or Class Records. |
| Audit | `audit_logs` | Append-only record of sensitive mutations (`old_values`, `new_values`, actor, timestamp). |

## 3. Data Integrity & Security Rules

- **Parameterized Queries Only**: All reads/writes must use `mysql2` prepared statements (`?` placeholders).
- **Foreign Keys**: `ON DELETE RESTRICT` on core academic records to prevent accidental cascade loss of grades/attendance; `ON DELETE CASCADE` only on `notification_logs -> notification_outbox`.
- **Soft Deletes**: `users`, `classes`, `students`, `parents`, `assessments` carry `deleted_at`.
- **Audit Timestamps**: Every mutable table carries `created_at` and `updated_at`.
- **Uniqueness Guards**:
  - `uq_attendance_class_student_date (class_id, student_id, attendance_date)`
  - `uq_assessment_student (assessment_id, student_id)`
  - `uq_class_record_unique (class_id, student_id, quarter_id)`
  - `uq_notification_idempotency (idempotency_key)`
