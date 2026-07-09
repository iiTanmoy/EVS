import { Router, Request, Response } from "express";
import bcrypt from "bcrypt";
import crypto from "crypto";
import { ethers } from "ethers";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { config } from "../config";
import { validate } from "../middleware/validate.middleware";
import { registrationLimiter, otpLimiter, loginLimiter } from "../middleware/rateLimit.middleware";
import { authenticate, requirePasswordChanged, AuthPayload } from "../middleware/auth.middleware";
import { sendOtpEmail, sendCredentialsEmail } from "../services/email.service";
import { registerVoterOnChain } from "../services/blockchain.service";
import { issueTokens, revokeRefreshToken } from "../utils/jwt.util";

const router = Router();

const registerSchema = z.object({
  fullName: z.string().min(2).max(100),
  govId: z.string().min(4).max(50),
  email: z.string().email(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  constituency: z.string().min(2).max(100),
});

const verifyOtpSchema = z.object({
  email: z.string().email(),
  otp: z.string().length(6),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  isAdmin: z.boolean().optional().default(false),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(10),
});

// ─── Register ─────────────────────────────────────────────────────────────

router.post("/register", registrationLimiter, validate(registerSchema), async (req: Request, res: Response) => {
  const { fullName, govId, email, dob, constituency } = req.body as z.infer<typeof registerSchema>;

  // Deterministic hashes — raw PII never stored in plaintext
  const govIdHash = ethers.keccak256(ethers.toUtf8Bytes(govId));
  const dobHash = ethers.keccak256(ethers.toUtf8Bytes(dob));
  const salt = crypto.randomBytes(16).toString("hex");
  const identityHash = ethers.keccak256(ethers.toUtf8Bytes(govId + email + salt));

  const existing = await prisma.voter.findFirst({
    where: { OR: [{ email }, { govIdHash }] },
  });
  if (existing) {
    res.status(409).json({ error: "An account with this email or government ID already exists." });
    return;
  }

  const voter = await prisma.voter.create({
    data: {
      fullName,
      govIdHash,
      email,
      dobHash,
      constituency,
      identityHash,
      passwordHash: "PENDING",
      isVerified: false,
    },
  });

  // Generate OTP (6-digit)
  const otpPlain = crypto.randomInt(100000, 999999).toString();
  const otpHash = await bcrypt.hash(otpPlain, 10);
  const expiresAt = new Date(Date.now() + config.otp.expiryMinutes * 60 * 1000);

  await prisma.otp.create({
    data: {
      voterId: voter.id,
      otpHash,
      expiresAt,
      purpose: "REGISTRATION",
    },
  });

  await sendOtpEmail(email, otpPlain, config.otp.expiryMinutes);

  res.status(201).json({ message: "Registration initiated. Check your email for the verification code.", voterId: voter.id });
});

// ─── Resend OTP ────────────────────────────────────────────────────────────

router.post("/resend-otp", otpLimiter, async (req: Request, res: Response) => {
  const { email } = req.body as { email: string };
  if (!email) { res.status(400).json({ error: "email required" }); return; }

  const voter = await prisma.voter.findUnique({ where: { email } });
  if (!voter || voter.isVerified) { res.status(400).json({ error: "Invalid request" }); return; }

  const latestOtp = await prisma.otp.findFirst({
    where: { voterId: voter.id, purpose: "REGISTRATION", usedAt: null },
    orderBy: { createdAt: "desc" },
  });

  if (latestOtp) {
    if (latestOtp.resendCount >= config.otp.maxResends) {
      res.status(429).json({ error: "Maximum OTP resend limit reached. Please re-register." });
      return;
    }
    const secondsSinceLastSend = (Date.now() - latestOtp.lastSentAt.getTime()) / 1000;
    if (secondsSinceLastSend < config.otp.rateLimitSeconds) {
      res.status(429).json({ error: `Wait ${Math.ceil(config.otp.rateLimitSeconds - secondsSinceLastSend)}s before resending.` });
      return;
    }
  }

  const otpPlain = crypto.randomInt(100000, 999999).toString();
  const otpHash = await bcrypt.hash(otpPlain, 10);
  const expiresAt = new Date(Date.now() + config.otp.expiryMinutes * 60 * 1000);

  await prisma.otp.create({
    data: {
      voterId: voter.id,
      otpHash,
      expiresAt,
      purpose: "REGISTRATION",
      resendCount: (latestOtp?.resendCount ?? 0) + 1,
    },
  });

  await sendOtpEmail(email, otpPlain, config.otp.expiryMinutes);
  res.json({ message: "OTP resent." });
});

// ─── Verify OTP ────────────────────────────────────────────────────────────

router.post("/verify-otp", validate(verifyOtpSchema), async (req: Request, res: Response) => {
  const { email, otp } = req.body as z.infer<typeof verifyOtpSchema>;

  const voter = await prisma.voter.findUnique({ where: { email } });
  if (!voter) { res.status(404).json({ error: "Voter not found" }); return; }
  if (voter.isVerified) { res.status(400).json({ error: "Already verified" }); return; }

  const latestOtp = await prisma.otp.findFirst({
    where: { voterId: voter.id, purpose: "REGISTRATION", usedAt: null },
    orderBy: { createdAt: "desc" },
  });

  if (!latestOtp || latestOtp.expiresAt < new Date()) {
    res.status(400).json({ error: "OTP expired or not found. Please request a new one." });
    return;
  }

  const valid = await bcrypt.compare(otp, latestOtp.otpHash);
  if (!valid) { res.status(400).json({ error: "Invalid OTP" }); return; }

  await prisma.otp.update({ where: { id: latestOtp.id }, data: { usedAt: new Date() } });

  // Generate temp password with 128-bit entropy — plaintext NEVER persisted
  const tempPassword = crypto.randomBytes(16).toString("base64url");
  const passwordHash = await bcrypt.hash(tempPassword, 12);

  // Ephemeral wallet for signing (voter-specific)
  const voterWallet = ethers.Wallet.createRandom();

  let txHash: string | undefined;
  try {
    txHash = await registerVoterOnChain(voter.identityHash, voterWallet.address);
  } catch (err) {
    console.error("Blockchain registration failed:", err);
    // Continue off-chain — blockchain can be retried by admin
  }

  await prisma.voter.update({
    where: { id: voter.id },
    data: {
      isVerified: true,
      passwordHash,
      walletAddress: voterWallet.address,
      mustChangePassword: true,
    },
  });

  await prisma.auditLog.create({
    data: {
      action: "VOTER_REGISTERED",
      entityType: "Voter",
      entityId: voter.id,
      voterId: voter.id,
      txHash,
      ipAddress: req.ip,
    },
  });

  // Send credentials — tempPassword discarded after this
  await sendCredentialsEmail(email, voter.id, tempPassword);

  res.json({ message: "Verification successful. Your credentials have been emailed." });
});

// ─── Login ────────────────────────────────────────────────────────────────

router.post("/login", loginLimiter, validate(loginSchema), async (req: Request, res: Response) => {
  const { email, password, isAdmin } = req.body as z.infer<typeof loginSchema>;

  if (isAdmin) {
    const admin = await prisma.admin.findUnique({ where: { email } });
    if (!admin || !admin.active) {
      res.status(401).json({ error: "Invalid credentials" });
      return;
    }
    const valid = await bcrypt.compare(password, admin.passwordHash);
    if (!valid) { res.status(401).json({ error: "Invalid credentials" }); return; }

    const { accessToken, refreshToken } = await issueTokens({
      sub: admin.id,
      role: admin.role,
      email: admin.email,
    }, "admin");

    await prisma.auditLog.create({
      data: { action: "ADMIN_LOGIN", entityType: "Admin", entityId: admin.id, adminId: admin.id, ipAddress: req.ip },
    });

    res.json({ accessToken, refreshToken, role: admin.role });
    return;
  }

  const voter = await prisma.voter.findUnique({ where: { email } });
  if (!voter || !voter.isVerified) {
    res.status(401).json({ error: "Invalid credentials or account not verified" });
    return;
  }
  const valid = await bcrypt.compare(password, voter.passwordHash);
  if (!valid) { res.status(401).json({ error: "Invalid credentials" }); return; }

  const { accessToken, refreshToken } = await issueTokens({
    sub: voter.id,
    role: voter.role,
    email: voter.email,
    mustChangePassword: voter.mustChangePassword,
  }, "voter");

  res.json({ accessToken, refreshToken, mustChangePassword: voter.mustChangePassword });
});

// ─── Refresh token ────────────────────────────────────────────────────────

router.post("/refresh", async (req: Request, res: Response) => {
  const { refreshToken } = req.body as { refreshToken?: string };
  if (!refreshToken) { res.status(400).json({ error: "refreshToken required" }); return; }

  const stored = await prisma.refreshToken.findUnique({ where: { token: refreshToken } });
  if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
    res.status(401).json({ error: "Invalid or expired refresh token" });
    return;
  }

  let payload: AuthPayload;
  try {
    payload = require("jsonwebtoken").verify(refreshToken, config.jwt.refreshSecret) as AuthPayload;
  } catch {
    res.status(401).json({ error: "Invalid refresh token" });
    return;
  }

  await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });

  const entityType = stored.voterId ? "voter" : "admin";
  const { accessToken, refreshToken: newRefresh } = await issueTokens(payload, entityType as "voter" | "admin");
  res.json({ accessToken, refreshToken: newRefresh });
});

// ─── Change password ──────────────────────────────────────────────────────

router.post("/change-password", authenticate, validate(changePasswordSchema), async (req: Request, res: Response) => {
  const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>;
  const userId = req.user!.sub;
  const role = req.user!.role;

  if (role === "VOTER") {
    const voter = await prisma.voter.findUnique({ where: { id: userId } });
    if (!voter) { res.status(404).json({ error: "Not found" }); return; }
    const valid = await bcrypt.compare(currentPassword, voter.passwordHash);
    if (!valid) { res.status(400).json({ error: "Current password incorrect" }); return; }
    const newHash = await bcrypt.hash(newPassword, 12);
    await prisma.voter.update({ where: { id: userId }, data: { passwordHash: newHash, mustChangePassword: false } });
  } else {
    const admin = await prisma.admin.findUnique({ where: { id: userId } });
    if (!admin) { res.status(404).json({ error: "Not found" }); return; }
    const valid = await bcrypt.compare(currentPassword, admin.passwordHash);
    if (!valid) { res.status(400).json({ error: "Current password incorrect" }); return; }
    const newHash = await bcrypt.hash(newPassword, 12);
    await prisma.admin.update({ where: { id: userId }, data: { passwordHash: newHash } });
  }

  // Revoke all existing refresh tokens for this user
  await revokeRefreshToken(userId, role === "VOTER" ? "voter" : "admin");

  res.json({ message: "Password changed successfully. Please log in again." });
});

// ─── Logout ───────────────────────────────────────────────────────────────

router.post("/logout", async (req: Request, res: Response) => {
  const { refreshToken } = req.body as { refreshToken?: string };
  if (refreshToken) {
    await prisma.refreshToken.updateMany({ where: { token: refreshToken }, data: { revokedAt: new Date() } });
  }
  res.json({ message: "Logged out" });
});

export default router;
