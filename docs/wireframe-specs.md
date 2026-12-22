# Low-Fidelity Figma Wireframe Specs & Component Inventory

Scope: **Phase 0 Planning & Design** (low-fidelity layout specifications and reusable UI component inventory).  
Target: Responsive web app & PWA (Desktop `1280px+`, Tablet `768px–1279px`, Mobile `375px–767px`).

## 1. Design System Foundations (Low-Fi Tokens)

- **Layout Grid**:
  - Desktop: 12-column grid, `240px` collapsible left sidebar + `64px` top bar + fluid main canvas (`max-width: 1440px`, `24px` gutter).
  - Tablet: Collapsed icon rail (`64px`) or slide-over drawer + `56px` top bar.
  - Mobile PWA: Single-column stack + sticky top bar + bottom navigation bar (4 core tabs: Dashboard, Attendance, Scores, Record).
- **Typography Scale**: Inter / system sans-serif (`H1 24px/32px`, `H2 20px/28px`, `Body 14px/20px`, `Table Cell 13px/18px`, `Caption 12px/16px`).
- **Low-Fi Semantic States**:
  - Neutral grayscale surfaces during wireframing, reserved status badges for:
    - Attendance: `P` (Present), `A` (Absent), `L` (Late), `E` (Excused)
    - Grade Status: `PASSED` (≥75), `FAILED` (<75), `INC`
    - Notification Opt-In: `OPTED_IN`, `PENDING`, `OPTED_OUT`

---

## 2. Core Screen Wireframe Specs

### 2.1 Login (`/login`)
- **Purpose**: Secure teacher/admin sign-in with PWA-friendly centered card.
- **Layout Blueprint**:
  ```
  +----------------------------------------------------------+
  |                       [Tinuon Logo]                      |
  |             "Teacher Productivity Workspace"             |
  |                                                          |
  |   +--------------------------------------------------+   |
  |   | Email Address                                    |   |
  |   | [ teacher@school.edu.ph                        ] |   |
  |   | Password                                         |   |
  |   | [ ••••••••••••••                          (eye)] |   |
  |   | [x] Remember this device    Forgot password?     |   |
  |   | [              Sign In (Primary)               ] |   |
  |   |                                                  |   |
  |   | Inline Error Banner Slot (role="alert")          |   |
  |   +--------------------------------------------------+   |
  |                  School Year 2026-2027                   |
  +----------------------------------------------------------+
  ```
- **Key States**: Default, Loading/Submitting, Invalid Credentials Error, Account Disabled.

### 2.2 Daily Dashboard (`/dashboard`)
- **Purpose**: At-a-glance teacher cockpit for today's classes, attendance completion, and reminders.
- **Layout Blueprint**:
  ```
  +---------+------------------------------------------------+
  | Sidebar | Top Bar: Greeting | Active Quarter | Profile   |
  |         +------------------------------------------------+
  | Dash *  | [KPI: Classes] [KPI: Present %] [KPI: Pending] |
  | Attend  +---------------------------------+--------------+
  | Scores  | Today's Schedule / Quick Cards  | Daily Agenda |
  | Record  | +-----------------------------+ | & Reminders  |
  | Setting | | Gr 10-Rizal | Math 10       | | [ ] Check Q1 |
  |         | | [Take Attendance] [Scores]  | | [ ] Submit   |
  |         | +-----------------------------+ | [+ Add]      |
  |         | Recent Notification Queue (Read |              |
  |         | -Only isolated status badge)    |              |
  +---------+---------------------------------+--------------+
  ```
- **Key States**: Empty (no classes assigned), Normal, Offline PWA notice banner.

### 2.3 Attendance Sheet (`/attendance`)
- **Purpose**: Fast daily grid entry with one-tap status toggles and optional absence alert preview.
- **Layout Blueprint**:
  ```
  +----------------------------------------------------------+
  | Filters: [Class v] [Date Picker < 2026-12-22 >] [Search] |
  | Actions: [Mark All Present] [Save Attendance]            |
  +----------------------------------------------------------+
  | #  | Student Name (LRN)     | P | A | L | E | Remarks    |
  |----|------------------------|---|---|---|---|------------|
  | 01 | Dela Cruz, Juan        |(*)|( )|( )|( )| [        ] |
  | 02 | Santos, Maria          |( )|(*)|( )|( )| [Sick    ] |
  +----------------------------------------------------------+
  | Sticky Footer: P: 34 | A: 1 | L: 0 | E: 0 | Unsaved dot  |
  | Optional isolated drawer: Parent Alert Status (Async)    |
  +----------------------------------------------------------+
  ```
- **Interactions**: Keyboard arrows / `P`,`A`,`L`,`E` hotkeys, dirty-state warning on navigate, non-blocking save (notification outbox queued separately in later phase).

### 2.4 Score Sheet (`/scores`)
- **Purpose**: Manage assessments (`WW`, `PT`, `QA`) and enter raw scores inline with validation against `max_score`.
- **Layout Blueprint**:
  ```
  +----------------------------------------------------------+
  | Toolbar: [Class v] [Quarter v] [Tabs: WW | PT | QA]      |
  | Actions: [+ New Assessment] [Export CSV] [Save Scores]   |
  +----------------------------------------------------------+
  | Student Name     | Quiz 1 (/20) | Quiz 2 (/25) | Total   |
  |------------------|--------------|--------------|---------|
  | Dela Cruz, Juan  | [ 18 ]       | [ 23 ]       | 41 / 45 |
  | Santos, Maria    | [ 15 ]       | [ M ] (miss) | 15 / 45 |
  +----------------------------------------------------------+
  | Validation Toast: "Score cannot exceed max score (20)."  |
  +----------------------------------------------------------+
  ```
- **Key States**: Missing score indicator (`M`), out-of-range error border, locked quarter read-only mode.

### 2.5 Class Record (`/class-record`)
- **Purpose**: Read-only / auto-computed DepEd E-Class Record summary showing WW, PT, QA Percentage Scores (PS), Weighted Scores (WS), Initial Grade, and Transmuted Quarterly Grade.
- **Layout Blueprint**:
  ```
  +----------------------------------------------------------+
  | Header: [Class v] [Quarter v] [Weight Badge: 40/40/20]   |
  | Actions: [Recalculate] [Print / Export]                  |
  +----------------------------------------------------------+
  | Student       | WW(40%)      | PT(40%)      | QA(20%) |QG|
  |               | Tot  PS  WS  | Tot  PS  WS  | PS  WS  |  |
  |---------------|--------------|--------------|---------|--|
  | Dela Cruz, J. | 41  91.1 36.4| 85  85.0 34.0| 90 18.0 |92|
  +----------------------------------------------------------+
  | Summary Footer: Passed: 34 | Failed: 1 | Class Avg: 86.4 |
  +----------------------------------------------------------+
  ```
- **Key States**: Sticky left column (student name) for horizontal scroll on tablet/mobile; quarter locked indicator.

### 2.6 Settings (`/settings`)
- **Purpose**: Teacher profile, academic year/quarter selection, DepEd grading weight profiles, and isolated Parent Notification integration settings.
- **Layout Blueprint**:
  ```
  +----------------------------------------------------------+
  | Tabs: [Profile] [Grading Weights] [Notifications] [PWA]  |
  +----------------------------------------------------------+
  | Grading Weights Tab:                                     |
  |   Select Profile: [JHS_SCIENCE_MATH (40/40/20) v]        |
  |   WW [40]%  +  PT [40]%  +  QA [20]%  =  100% (Valid)    |
  |                                                          |
  | Notifications Tab (Isolated — Optional):                 |
  |   Meta Messenger: [Status: Not Connected / App Review]   |
  |   Fallback Email (Nodemailer): [Toggle On/Off]           |
  |   Fallback SMS (Semaphore):    [Toggle On/Off]           |
  +----------------------------------------------------------+
  ```

---

## 3. Reusable Component Inventory (Figma Library)

| Category | Component | Variants / Props |
| --- | --- | --- |
| Shell | `AppSidebar`, `TopBar`, `BottomTabBar`, `PageHeader` | Expanded, Collapsed, Mobile |
| Navigation | `ClassSelector`, `QuarterSelector`, `SegmentedTabs` | `WW / PT / QA`, Settings tabs |
| Forms | `TextInput`, `PasswordInput`, `DatePicker`, `WeightInputGroup`, `SearchBar` | Default, Focus, Error, Disabled |
| Data Display | `DataGrid`, `StickyNameColumn`, `KpiCard`, `StatusBadge`, `WeightSummaryPill`, `ReminderCard` | Density: Compact / Comfortable |
| Attendance | `AttendanceToggleGroup` | `P`, `A`, `L`, `E` + keyboard focus |
| Feedback | `ToastBanner`, `InlineAlert`, `ModalDialog`, `EmptyState`, `OfflineBanner`, `SaveStatusIndicator` | Info, Success, Warning, Error |
| Actions | `PrimaryButton`, `SecondaryButton`, `IconButton`, `DropdownMenu` | Default, Hover, Loading, Disabled |
