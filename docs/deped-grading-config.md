# DepEd-Aligned Grading Weights & Configuration Specification

Reference: **DepEd Order No. 8, s. 2015** (*Policy Guidelines on Classroom Assessment for the K to 12 Basic Education Program*).  
Machine-readable config: [`backend/src/config/grading-weights.config.json`](../backend/src/config/grading-weights.config.json)

## 1. Grading Components

Every class/section maps to exactly one `grading_weight_profiles` record containing three percentage weights that **must sum to `100.00`**:

| Code | Component | Typical Artifacts |
| --- | --- | --- |
| `WW` | Written Works | Quizzes, unit tests, long tests, essays, seatworks |
| `PT` | Performance Tasks | Lab work, projects, presentations, practical outputs, portfolios |
| `QA` | Quarterly Assessment | End-of-quarter periodical exam or culminating output |

## 2. Standard DepEd Weight Matrix

### Grades 1 to 10 (Elementary & Junior High School)

| Profile Code | Subject Group | WW | PT | QA | Total |
| --- | --- | ---: | ---: | ---: | ---: |
| `JHS_LANG_AP_ESP` | Languages (English, Filipino), AP, EsP | 30% | 50% | 20% | 100% |
| `JHS_SCIENCE_MATH` | Science, Mathematics | 40% | 40% | 20% | 100% |
| `JHS_MAPEH_EPP_TLE` | MAPEH, EPP, TLE | 20% | 60% | 20% | 100% |

### Grades 11 to 12 (Senior High School)

| Profile Code | Track / Subject Group | WW | PT | QA | Total |
| --- | --- | ---: | ---: | ---: | ---: |
| `SHS_CORE` | Core Subjects | 25% | 50% | 25% | 100% |
| `SHS_ACAD_OTHER` | Academic Track — All Other Subjects | 25% | 45% | 30% | 100% |
| `SHS_ACAD_IMMERSION_RESEARCH` | Academic Track — Work Immersion / Research / Business Simulation / Exhibit | 35% | 40% | 25% | 100% |
| `SHS_TVL_SPORTS_ARTS_OTHER` | TVL / Sports / Arts & Design — All Other Subjects | 20% | 60% | 20% | 100% |
| `SHS_TVL_SPORTS_ARTS_IMMERSION` | TVL / Sports / Arts & Design — Work Immersion / Research / Exhibit | 20% | 60% | 20% | 100% |

## 3. Computation Pipeline (Phase 2 Reference — Not Implemented in Phase 0)

For each student in a class and quarter:

1. **Raw Total Score** per component (`WW`, `PT`, `QA`):
   $$\text{Total}_{\text{comp}} = \sum \text{score}_{i}$$
2. **Highest Possible Score (HPS)** per component:
   $$\text{HPS}_{\text{comp}} = \sum \text{max\_score}_{i}$$
3. **Percentage Score (PS)**:
   $$\text{PS}_{\text{comp}} = \left(\frac{\text{Total}_{\text{comp}}}{\text{HPS}_{\text{comp}}}\right) \times 100$$
4. **Weighted Score (WS)**:
   $$\text{WS}_{\text{comp}} = \text{PS}_{\text{comp}} \times \left(\frac{\text{weight}_{\text{comp}}}{100}\right)$$
5. **Initial Grade**:
   $$\text{Initial Grade} = \text{WS}_{\text{WW}} + \text{WS}_{\text{PT}} + \text{WS}_{\text{QA}}$$
6. **Quarterly Grade (Transmuted)**:
   Lookup `Initial Grade` in the DepEd Order No. 8, s. 2015 Transmutation Table (`60.00–61.59 → 75`, `98.40–99.99 → 99`, `100.00 → 100`).

## 4. Configuration Validation Rules

- `ww_weight`, `pt_weight`, `qa_weight` are stored as `DECIMAL(5,2)`.
- Database constraint: `CHECK (ww_weight >= 0 AND pt_weight >= 0 AND qa_weight >= 0 AND (ww_weight + pt_weight + qa_weight) = 100.00)`.
- Application validation (Zod, to be wired in Phase 1): reject any profile where `Math.abs((ww + pt + qa) - 100) > 0.001`.
- Custom school/teacher overrides may be cloned as `is_system_default = FALSE` without mutating system default profiles.

## 5. Remarks & Descriptors

| Transmuted Grade | Descriptor | Status |
| --- | --- | --- |
| 90–100 | Outstanding | `PASSED` |
| 85–89 | Very Satisfactory | `PASSED` |
| 80–84 | Satisfactory | `PASSED` |
| 75–79 | Fairly Satisfactory | `PASSED` |
| Below 75 | Did Not Meet Expectations | `FAILED` |
