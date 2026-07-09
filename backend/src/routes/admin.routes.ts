import { Router, Request, Response } from "express";
import bcrypt from "bcrypt";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { config } from "../config";
import { validate } from "../middleware/validate.middleware";
import { authenticate, requireRole } from "../middleware/auth.middleware";
import {
  createElectionOnChain,
  addCandidateOnChain,
  openElectionOnChain,
  closeElectionOnChain,
  finalizeElectionOnChain,
  publishElectionOnChain,
  revealVoteOnChain,
  anchorVoterMerkleRoot,
} from "../services/blockchain.service";
import { sendAdminInviteEmail } from "../services/email.service";

const router = Router();

// All admin routes require authentication + ADMIN or SUPER_ADMIN role
router.use(authenticate, requireRole("ADMIN", "SUPER_ADMIN"));

// ─── Election CRUD ────────────────────────────────────────────────────────

const electionSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().max(2000),
  constituency: z.string().optional(),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
});

router.post("/elections", validate(electionSchema), async (req: Request, res: Response) => {
  const { title, description, constituency, startTime, endTime } = req.body as z.infer<typeof electionSchema>;

  let chainId: number | undefined;
  let txHash: string | undefined;
  try {
    const result = await createElectionOnChain(
      title,
      description,
      Math.floor(new Date(startTime).getTime() / 1000),
      Math.floor(new Date(endTime).getTime() / 1000)
    );
    chainId = result.chainId;
    txHash = result.txHash;
  } catch (err) {
    console.error("createElection on-chain failed:", err);
  }

  const election = await prisma.election.create({
    data: {
      title,
      description,
      constituency,
      startTime: new Date(startTime),
      endTime: new Date(endTime),
      status: "DRAFT",
      chainId,
      txHash,
      createdBy: req.user!.sub,
    },
  });

  await prisma.auditLog.create({
    data: { action: "ELECTION_CREATED", entityType: "Election", entityId: election.id, adminId: req.user!.sub, electionId: election.id, txHash },
  });

  res.status(201).json(election);
});

router.get("/elections", async (_req: Request, res: Response) => {
  const elections = await prisma.election.findMany({
    include: { candidates: true, _count: { select: { votes: true } } },
    orderBy: { createdAt: "desc" },
  });
  res.json(elections);
});

router.get("/elections/:id", async (req: Request, res: Response) => {
  const election = await prisma.election.findUnique({
    where: { id: req.params.id },
    include: { candidates: true },
  });
  if (!election) { res.status(404).json({ error: "Not found" }); return; }
  res.json(election);
});

// ─── Election lifecycle transitions ──────────────────────────────────────

router.post("/elections/:id/open", async (req: Request, res: Response) => {
  const election = await prisma.election.findUnique({ where: { id: req.params.id } });
  if (!election || election.status !== "DRAFT") { res.status(400).json({ error: "Cannot open: election not in DRAFT" }); return; }

  let txHash: string | undefined;
  if (election.chainId) {
    try { txHash = await openElectionOnChain(election.chainId); } catch (err) { console.error(err); }
  }

  const updated = await prisma.election.update({ where: { id: election.id }, data: { status: "OPEN" } });
  await prisma.auditLog.create({ data: { action: "ELECTION_OPENED", entityType: "Election", entityId: election.id, adminId: req.user!.sub, electionId: election.id, txHash } });
  res.json(updated);
});

router.post("/elections/:id/close", async (req: Request, res: Response) => {
  const election = await prisma.election.findUnique({ where: { id: req.params.id } });
  if (!election || election.status !== "OPEN") { res.status(400).json({ error: "Cannot close: election not in OPEN" }); return; }

  let txHash: string | undefined;
  if (election.chainId) {
    try { txHash = await closeElectionOnChain(election.chainId); } catch (err) { console.error(err); }
  }

  const updated = await prisma.election.update({ where: { id: election.id }, data: { status: "CLOSED" } });
  await prisma.auditLog.create({ data: { action: "ELECTION_CLOSED", entityType: "Election", entityId: election.id, adminId: req.user!.sub, electionId: election.id, txHash } });
  res.json(updated);
});

router.post("/elections/:id/tally", async (req: Request, res: Response) => {
  const election = await prisma.election.findUnique({
    where: { id: req.params.id },
    include: { votes: true, candidates: true },
  });
  if (!election || election.status !== "CLOSED") { res.status(400).json({ error: "Cannot tally: election not CLOSED" }); return; }

  // Reveal all votes on-chain and update DB tallies
  for (const vote of election.votes) {
    if (vote.revealed || !vote.salt || !vote.candidateId) continue;
    const voter = await prisma.voter.findUnique({ where: { id: vote.voterId }, select: { identityHash: true } });
    if (!voter || !election.chainId) continue;

    const candidate = election.candidates.find((c: { id: string; chainId: number | null }) => c.id === vote.candidateId);
    if (!candidate?.chainId) continue;

    try {
      const revealTx = await revealVoteOnChain(election.chainId, voter.identityHash, candidate.chainId, vote.salt);
      await prisma.vote.update({ where: { id: vote.id }, data: { revealed: true, revealedAt: new Date(), revealTxHash: revealTx } });
      await prisma.candidate.update({ where: { id: vote.candidateId! }, data: { voteCount: { increment: 1 } } });
    } catch (err) {
      console.error("reveal failed for vote", vote.id, err);
    }
  }

  let txHash: string | undefined;
  if (election.chainId) {
    try { txHash = await finalizeElectionOnChain(election.chainId); } catch (err) { console.error(err); }
  }

  const updated = await prisma.election.update({ where: { id: election.id }, data: { status: "TALLIED" } });
  await prisma.auditLog.create({ data: { action: "ELECTION_TALLIED", entityType: "Election", entityId: election.id, adminId: req.user!.sub, electionId: election.id, txHash } });
  res.json(updated);
});

router.post("/elections/:id/publish", async (req: Request, res: Response) => {
  const election = await prisma.election.findUnique({ where: { id: req.params.id } });
  if (!election || election.status !== "TALLIED") { res.status(400).json({ error: "Cannot publish: election not TALLIED" }); return; }

  let txHash: string | undefined;
  if (election.chainId) {
    try { txHash = await publishElectionOnChain(election.chainId); } catch (err) { console.error(err); }
  }

  const updated = await prisma.election.update({ where: { id: election.id }, data: { status: "PUBLISHED" } });
  await prisma.auditLog.create({ data: { action: "ELECTION_PUBLISHED", entityType: "Election", entityId: election.id, adminId: req.user!.sub, electionId: election.id, txHash } });
  res.json(updated);
});

// ─── Candidate management (admin-only, enforced here + on-chain) ──────────

const candidateSchema = z.object({
  name: z.string().min(2).max(100),
  party: z.string().min(1).max(100),
  constituency: z.string().min(2).max(100),
});

router.post("/elections/:id/candidates", validate(candidateSchema), async (req: Request, res: Response) => {
  const { name, party, constituency } = req.body as z.infer<typeof candidateSchema>;

  const election = await prisma.election.findUnique({ where: { id: req.params.id } });
  if (!election || election.status !== "DRAFT") { res.status(400).json({ error: "Candidates can only be added during DRAFT" }); return; }

  let chainCandidateId: number | undefined;
  let txHash: string | undefined;
  if (election.chainId) {
    try {
      const result = await addCandidateOnChain(election.chainId, name, party, constituency);
      chainCandidateId = result.chainId;
      txHash = result.txHash;
    } catch (err) { console.error(err); }
  }

  const candidate = await prisma.candidate.create({
    data: { electionId: election.id, name, party, constituency, chainId: chainCandidateId },
  });

  await prisma.auditLog.create({ data: { action: "CANDIDATE_ADDED", entityType: "Candidate", entityId: candidate.id, adminId: req.user!.sub, electionId: election.id, txHash } });
  res.status(201).json(candidate);
});

// ─── Admin management (super-admin only) ─────────────────────────────────

const inviteSchema = z.object({ email: z.string().email() });

router.post("/invite", requireRole("SUPER_ADMIN"), validate(inviteSchema), async (req: Request, res: Response) => {
  const { email } = req.body as z.infer<typeof inviteSchema>;

  const existing = await prisma.admin.findUnique({ where: { email } });
  if (existing) { res.status(409).json({ error: "Admin with this email already exists" }); return; }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await prisma.adminInvite.create({ data: { token, email, invitedBy: req.user!.sub, expiresAt } });

  const inviteUrl = `${process.env.FRONTEND_URL || "http://localhost:5173"}/admin/accept-invite?token=${token}`;
  await sendAdminInviteEmail(email, inviteUrl, 24);

  res.json({ message: "Invitation sent", expiresAt });
});

router.post("/accept-invite", async (req: Request, res: Response) => {
  const { token, password } = req.body as { token?: string; password?: string };
  if (!token || !password) { res.status(400).json({ error: "token and password required" }); return; }
  if (password.length < 10) { res.status(400).json({ error: "Password must be at least 10 characters" }); return; }

  const invite = await prisma.adminInvite.findUnique({ where: { token } });
  if (!invite || invite.usedAt || invite.expiresAt < new Date()) {
    res.status(400).json({ error: "Invalid or expired invite" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await prisma.admin.create({
    data: { email: invite.email, passwordHash, role: "ADMIN", inviteId: invite.id },
  });

  await prisma.adminInvite.update({ where: { id: invite.id }, data: { usedAt: new Date() } });
  res.json({ message: "Admin account created. You can now log in.", adminId: admin.id });
});

router.get("/admins", requireRole("SUPER_ADMIN"), async (_req: Request, res: Response) => {
  const admins = await prisma.admin.findMany({ select: { id: true, email: true, role: true, active: true, createdAt: true } });
  res.json(admins);
});

router.patch("/admins/:id/revoke", requireRole("SUPER_ADMIN"), async (req: Request, res: Response) => {
  const admin = await prisma.admin.findUnique({ where: { id: req.params.id } });
  if (!admin) { res.status(404).json({ error: "Admin not found" }); return; }

  await prisma.admin.update({ where: { id: req.params.id }, data: { active: false } });
  // Revoke all refresh tokens
  await prisma.refreshToken.updateMany({ where: { adminId: req.params.id }, data: { revokedAt: new Date() } });

  await prisma.auditLog.create({ data: { action: "ADMIN_REVOKED", entityType: "Admin", entityId: req.params.id, adminId: req.user!.sub } });
  res.json({ message: "Admin access revoked" });
});

// ─── Merkle anchor ────────────────────────────────────────────────────────

router.post("/merkle-anchor", requireRole("SUPER_ADMIN"), async (req: Request, res: Response) => {
  const txHash = await anchorVoterMerkleRoot();
  await prisma.auditLog.create({ data: { action: "MERKLE_ROOT_ANCHORED", entityType: "System", adminId: req.user!.sub, txHash } });
  res.json({ message: "Merkle root anchored", txHash });
});

// ─── Audit log ────────────────────────────────────────────────────────────

router.get("/audit", async (req: Request, res: Response) => {
  const { page = "1", limit = "50", electionId } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where: electionId ? { electionId } : {},
      orderBy: { createdAt: "desc" },
      skip,
      take: parseInt(limit),
    }),
    prisma.auditLog.count({ where: electionId ? { electionId } : {} }),
  ]);

  res.json({ logs, total, page: parseInt(page), limit: parseInt(limit) });
});

// ─── Voter list ────────────────────────────────────────────────────────────

router.get("/voters", async (req: Request, res: Response) => {
  const voters = await prisma.voter.findMany({
    select: { id: true, fullName: true, email: true, constituency: true, isVerified: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  res.json(voters);
});

export default router;
