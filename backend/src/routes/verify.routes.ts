import { Router, Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { validate } from "../middleware/validate.middleware";
import { authenticate } from "../middleware/auth.middleware";
import { encryptEmbedding, decryptEmbedding, cosineSimilarity } from "../services/face.service";
import { config } from "../config";

const router = Router();

const storeEmbeddingSchema = z.object({
  embedding: z.array(z.number()).min(128).max(512),
  consentGiven: z.literal(true),
  retainUntilIso: z.string().datetime(),
});

const verifyEmbeddingSchema = z.object({
  embedding: z.array(z.number()).min(128).max(512),
});

// ─── Check whether a face embedding exists for the authenticated voter ──────

router.get("/face/status", authenticate, async (req: Request, res: Response) => {
  const voterId = req.user!.sub;
  const existing = await prisma.faceEmbedding.findUnique({ where: { voterId }, select: { voterId: true } });
  res.json({ hasEmbedding: existing !== null });
});

// ─── Store face embedding at registration ──────────────────────────────────

router.post("/face/store", authenticate, validate(storeEmbeddingSchema), async (req: Request, res: Response) => {
  const voterId = req.user!.sub;
  const { embedding, consentGiven, retainUntilIso } = req.body as z.infer<typeof storeEmbeddingSchema>;

  const existing = await prisma.faceEmbedding.findUnique({ where: { voterId } });
  if (existing) {
    res.status(409).json({ error: "Face embedding already registered for this voter." });
    return;
  }

  const { ciphertext, iv } = encryptEmbedding(embedding);

  await prisma.faceEmbedding.create({
    data: {
      voterId,
      embeddingCipher: ciphertext,
      iv,
      consentGiven,
      retainUntil: new Date(retainUntilIso),
    },
  });

  res.json({ message: "Face embedding stored securely." });
});

// ─── Verify face embedding (compare live vs stored) ───────────────────────

router.post("/face/verify", authenticate, validate(verifyEmbeddingSchema), async (req: Request, res: Response) => {
  const voterId = req.user!.sub;
  const { embedding } = req.body as z.infer<typeof verifyEmbeddingSchema>;

  const stored = await prisma.faceEmbedding.findUnique({ where: { voterId } });
  if (!stored) {
    res.status(404).json({ error: "No face embedding on record for this voter.", code: "NO_EMBEDDING" });
    return;
  }

  const registeredEmbedding = decryptEmbedding(stored.embeddingCipher, stored.iv);
  const similarity = cosineSimilarity(embedding, registeredEmbedding);
  const passed = similarity >= config.faceEmbedding.similarityThreshold;

  res.json({ passed, similarity: Math.round(similarity * 1000) / 1000, threshold: config.faceEmbedding.similarityThreshold });
});

export default router;
