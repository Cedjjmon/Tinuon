# Tinuon

Tinuon is a classroom management and academic tracking web portal built for teachers—bringing together automated class records, quiz and exam score sheets, attendance grids, daily agendas/reminders, and isolated parent absence alerts in one workspace.

## Phase 0 Deliverables (Planning & Design)

- **DepEd Grading Weights & Config**: [`docs/deped-grading-config.md`](docs/deped-grading-config.md) and [`backend/src/config/grading-weights.config.json`](backend/src/config/grading-weights.config.json)
- **MySQL ERD & Schema DDL**: [`docs/database-erd.md`](docs/database-erd.md) and [`database/schema.sql`](database/schema.sql)
- **Low-Fidelity Figma Wireframe Specs & Component Inventory**: [`docs/wireframe-specs.md`](docs/wireframe-specs.md)
- **Isolated Notification Subsystem Boundary**: [`backend/src/integrations/notifications/README.md`](backend/src/integrations/notifications/README.md)
- **Hello World Services**: `frontend/` (Next.js + Tailwind CSS, PWA-ready) and `backend/` (Express + TypeScript + `mysql2` + `zod`)

## Local Quickstart (Phase 0)

1. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
2. Start MySQL 8.0 (auto-applies `database/schema.sql`):
   ```bash
   docker compose up -d mysql
   ```
3. Run the backend API (`http://localhost:4000`):
   ```bash
   npm --prefix backend install
   npm --prefix backend run dev
   ```
4. Run the frontend (`http://localhost:3000`):
   ```bash
   npm --prefix frontend install
   npm --prefix frontend run dev
   ```
5. Verify:
   - `GET http://localhost:4000/api/hello`
   - `GET http://localhost:4000/api/health`
   - Open `http://localhost:3000`
