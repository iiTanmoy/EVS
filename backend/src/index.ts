import { config } from "./config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { createServer } from "http";
import { Server as SocketIOServer } from "socket.io";

import { apiLimiter } from "./middleware/rateLimit.middleware";
import authRoutes from "./routes/auth.routes";
import voteRoutes from "./routes/vote.routes";
import adminRoutes from "./routes/admin.routes";
import verifyRoutes from "./routes/verify.routes";
import publicRoutes from "./routes/public.routes";
import { prisma } from "./config/prisma";

const app = express();
const httpServer = createServer(app);

// ─── Socket.IO for live results ──────────────────────────────────────────────

export const io = new SocketIOServer(httpServer, {
  cors: { origin: config.cors.origin, methods: ["GET", "POST"] },
  path: "/ws",
});

io.on("connection", (socket) => {
  socket.on("subscribe:election", (electionId: string) => {
    socket.join(`election:${electionId}`);
  });
  socket.on("unsubscribe:election", (electionId: string) => {
    socket.leave(`election:${electionId}`);
  });
});

// ─── Middleware ──────────────────────────────────────────────────────────────

app.use(helmet());
app.use(cors({ origin: config.cors.origin, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(apiLimiter);

// ─── Routes ──────────────────────────────────────────────────────────────────

app.use("/auth", authRoutes);
app.use("/vote", voteRoutes);
app.use("/admin", adminRoutes);
app.use("/verify", verifyRoutes);
app.use("/public", publicRoutes);

app.get("/health", (_req, res) => res.json({ status: "ok", ts: new Date().toISOString() }));

// ─── 404 + error handler ──────────────────────────────────────────────────────

app.use((_req, res) => res.status(404).json({ error: "Not found" }));

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: config.nodeEnv === "production" ? "Internal server error" : err.message });
});

// ─── Boot ─────────────────────────────────────────────────────────────────────

async function bootstrap() {
  await prisma.$connect();
  httpServer.listen(config.port, () => {
    console.log(`EVS backend running on port ${config.port} (${config.nodeEnv})`);
  });
}

bootstrap().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

export { app, httpServer };
