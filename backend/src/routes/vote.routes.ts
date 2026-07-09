import { Router, Request, Response } from "express";
import crypto from "crypto";
import { ethers } from "ethers";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { validate } from "../middleware/validate.middleware";
import { authenticate, requirePasswordChanged } from "../middleware/auth.middleware";
import { castVoteOnChain, revealVoteOnChain } from "../services/blockchain.service";
import { sendVoteConfirmationEmail } from "../services/email.service";

const router = Router();

const castVoteSchema = z.object({
  electionId: z.string().uuid(),
  candidateId: z.string().uuid(),
});

const revealSchema = z.object({
  electionId: z.string().uuid(),
});

router.use(authenticate, requirePasswordChanged);

// ─── Cast vote (commit phase) ─────────────────────────────────────────────

router.post("/cast", validate(castVoteSchema), async (req: Request, res: Response) => {
  const { electionId, candidateId } = req.body as z.infer<typeof castVoteSchema>;
  const voterId = req.user!.sub;

  const election = await prisma.election.findUnique({ where: { id: electionId } });
  if (!election || election.status !== "OPEN") {
    res.status(400).json({ error: "Election is not currently open for voting." });
    return;
  }
  const now = new Date();
  if (now < election.startTime || now > election.endTime) {
    res.status(400).json({ error: "Voting window is not active." });
    return;
  }

  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, electionId, active: true },
  });
  if (!candidate) { res.status(404).json({ error: "Candidate not found" }); return; }

  // Double-voting check: DB-level defense in depth
  const existingVote = await prisma.vote.findUnique({ where: { voterId_electionId: { voterId, electionId } } });
  if (existingVote) {
    res.status(409).json({ error: "You have already cast a vote in this election." });
    return;
  }

  const voter = await prisma.voter.findUnique({ where: { id: voterId } });
  if (!voter) { res.status(404).json({ error: "Voter not found" }); return; }

  // Commit-reveal: generate salt and build commitment
  const salt = "0x" + crypto.randomBytes(32).toString("hex");
  const identityHash = voter.identityHash;
  const commitment = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ["uint256", "bytes32", "bytes32"],
      [candidate.chainId ?? 0, salt, identityHash]
    )
  );

  let txHash: string | undefined;
  if (election.chainId) {
    try {
      txHash = await castVoteOnChain(election.chainId, identityHash, commitment);
    } catch (err) {
      console.error("castVote on-chain failed:", err);
      res.status(502).json({ error: "Blockchain transaction failed. Please retry." });
      return;
    }
  }

  const vote = await prisma.vote.create({
    data: {
      voterId,
      electionId,
      candidateId,
      commitment,
      salt,
      txHash,
    },
  });

  await prisma.election.update({ where: { id: electionId }, data: { totalVotes: { increment: 1 } } });

  await prisma.auditLog.create({
    data: {
      action: "VOTE_CAST",
      entityType: "Vote",
      entityId: vote.id,
      voterId,
      electionId,
      txHash,
      ipAddress: req.ip,
    },
  });

  if (txHash) {
    await sendVoteConfirmationEmail(voter.email, election.title, txHash).catch(console.error);
  }

  res.json({ message: "Vote cast successfully.", txHash, voteId: vote.id });
});

// ─── Reveal vote (admin-triggered batch, but voter can check their own) ───

router.get("/receipt/:electionId", async (req: Request, res: Response) => {
  const voterId = req.user!.sub;
  const { electionId } = req.params;

  const vote = await prisma.vote.findUnique({
    where: { voterId_electionId: { voterId, electionId } },
    select: { txHash: true, castAt: true, revealed: true, revealTxHash: true },
  });

  if (!vote) { res.status(404).json({ error: "No vote found for this election" }); return; }
  res.json(vote);
});

export default router;
