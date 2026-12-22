import express, { Request, Response } from "express";
import cors from "cors";
import { env } from "./config/env";
import { checkDatabaseHealth } from "./db/pool";

const app = express();

app.use(
  cors({
    origin: env.CORS_ORIGIN,
    credentials: true,
  })
);
app.use(express.json());

// Phase 0 Hello World endpoint
app.get("/api/hello", async (_req: Request, res: Response) => {
  try {
    const db = await checkDatabaseHealth();
    res.status(200).json({
      message: "Hello World from Tinuon API",
      phase: "Phase 0 — Planning & Design",
      database: db,
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Database connection failed";
    res.status(503).json({
      message: "Hello World from Tinuon API (Database Unavailable)",
      phase: "Phase 0 — Planning & Design",
      database: { connected: false, error: errorMessage },
    });
  }
});

// Health endpoint for readiness verification
app.get("/api/health", async (_req: Request, res: Response) => {
  try {
    const db = await checkDatabaseHealth();
    res.status(200).json({
      status: "ok",
      service: "tinuon-backend",
      timestamp: new Date().toISOString(),
      database: db,
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Database connection failed";
    res.status(503).json({
      status: "degraded",
      service: "tinuon-backend",
      timestamp: new Date().toISOString(),
      database: { connected: false, error: errorMessage },
    });
  }
});

app.listen(env.PORT, () => {
  console.log(`[tinuon-backend] Phase 0 Hello World API listening on http://localhost:${env.PORT}`);
});
