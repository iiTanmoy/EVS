import { Router, Request, Response } from "express";
import { prisma } from "../config/prisma";
import { getProvider } from "../config/blockchain";

const router = Router();

// ─── Public: elections list ────────────────────────────────────────────────

router.get("/elections", async (_req: Request, res: Response) => {
  const elections = await prisma.election.findMany({
    where: { status: { in: ["OPEN", "PUBLISHED"] } },
    include: {
      candidates: { where: { active: true }, select: { id: true, name: true, party: true, constituency: true } },
    },
    orderBy: { startTime: "desc" },
  });
  res.json(elections);
});

router.get("/elections/past", async (_req: Request, res: Response) => {
  const elections = await prisma.election.findMany({
    where: { status: "PUBLISHED" },
    include: {
      candidates: { orderBy: { voteCount: "desc" } },
    },
    orderBy: { endTime: "desc" },
  });

  const results = elections.map((e: typeof elections[0]) => ({
    id: e.id,
    title: e.title,
    endTime: e.endTime,
    totalVotes: e.totalVotes,
    winner: e.candidates[0] ?? null,
  }));

  res.json(results);
});

router.get("/elections/:id/results", async (req: Request, res: Response) => {
  const election = await prisma.election.findUnique({
    where: { id: req.params.id },
    include: { candidates: { orderBy: { voteCount: "desc" } } },
  });
  if (!election) { res.status(404).json({ error: "Not found" }); return; }
  if (!["TALLIED", "PUBLISHED"].includes(election.status)) {
    res.status(403).json({ error: "Results are not yet available" });
    return;
  }
  res.json(election);
});

// ─── Public: audit trail ───────────────────────────────────────────────────

router.get("/audit", async (req: Request, res: Response) => {
  const { electionId, page = "1", limit = "50" } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where: electionId ? { electionId } : {},
      select: { id: true, action: true, entityType: true, entityId: true, txHash: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      skip,
      take: parseInt(limit),
    }),
    prisma.auditLog.count({ where: electionId ? { electionId } : {} }),
  ]);

  res.json({ logs, total, page: parseInt(page), limit: parseInt(limit) });
});

// ─── Block explorer proxy ──────────────────────────────────────────────────

router.get("/tx/:txHash", async (req: Request, res: Response) => {
  const { txHash } = req.params;
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    res.status(400).json({ error: "Invalid transaction hash format" });
    return;
  }
  try {
    const provider = getProvider();
    const [tx, receipt] = await Promise.all([
      provider.getTransaction(txHash),
      provider.getTransactionReceipt(txHash),
    ]);
    if (!tx) { res.status(404).json({ error: "Transaction not found" }); return; }
    res.json({ tx, receipt });
  } catch (err) {
    res.status(502).json({ error: "Failed to fetch transaction from blockchain" });
  }
});

export default router;
