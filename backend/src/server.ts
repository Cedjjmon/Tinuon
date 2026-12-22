import cookieParser from "cookie-parser";
import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import multer from "multer";
import { env } from "./config/env";
import { checkDatabaseHealth } from "./db/pool";
import authRoutes from "./routes/auth.routes";
import classesRoutes from "./routes/classes.routes";
import referenceRoutes from "./routes/reference.routes";
import sectionsRoutes from "./routes/sections.routes";
import studentsRoutes from "./routes/students.routes";
import { AppError } from "./utils/http";

const app = express();

app.use(
  cors({
    origin: env.CORS_ORIGIN,
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));

// Readiness / Hello endpoints
app.get("/api/hello", async (_req: Request, res: Response) => {
  try {
    const db = await checkDatabaseHealth();
    res.status(200).json({
      message: "Tinuon API is running",
      phase: "Phase 1 — Foundation & Authentication",
      database: db,
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Database connection failed";
    res.status(503).json({
      message: "Tinuon API (Database Unavailable)",
      phase: "Phase 1 — Foundation & Authentication",
      database: { connected: false, error: errorMessage },
    });
  }
});

app.get("/api/health", async (_req: Request, res: Response) => {
  try {
    const db = await checkDatabaseHealth();
    res.status(200).json({
      status: "ok",
      service: "tinuon-backend",
      phase: "Phase 1 — Foundation & Authentication",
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

// Phase 1 API Routes
app.use("/api/auth", authRoutes);
app.use("/api", referenceRoutes);
app.use("/api/sections", sectionsRoutes);
app.use("/api/classes", classesRoutes);
app.use("/api", studentsRoutes);

// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "Endpoint not found." });
});

// Centralized error handler
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: `File upload error: ${err.message}` });
    return;
  }

  console.error("[tinuon-backend] Unhandled error:", err);
  res.status(500).json({ error: "Internal server error." });
});

app.listen(env.PORT, () => {
  console.log(`[tinuon-backend] Phase 1 API listening on http://localhost:${env.PORT}`);
});
