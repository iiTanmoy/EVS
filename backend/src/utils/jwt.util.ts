import jwt from "jsonwebtoken";
import { prisma } from "../config/prisma";
import { config } from "../config";
import { AuthPayload } from "../middleware/auth.middleware";
import { Role } from "@prisma/client";
import { addDays, addMinutes } from "date-fns";

function parseDuration(s: string): Date {
  if (s.endsWith("m")) return addMinutes(new Date(), parseInt(s));
  if (s.endsWith("d")) return addDays(new Date(), parseInt(s));
  return addMinutes(new Date(), 15);
}

export async function issueTokens(
  payload: Omit<AuthPayload, "iat" | "exp">,
  entityType: "voter" | "admin"
): Promise<{ accessToken: string; refreshToken: string }> {
  const accessToken = jwt.sign(payload, config.jwt.accessSecret, {
    expiresIn: config.jwt.accessExpiresIn as jwt.SignOptions["expiresIn"],
  });

  const refreshToken = jwt.sign(payload, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiresIn as jwt.SignOptions["expiresIn"],
  });

  await prisma.refreshToken.create({
    data: {
      token: refreshToken,
      voterId: entityType === "voter" ? payload.sub : undefined,
      adminId: entityType === "admin" ? payload.sub : undefined,
      expiresAt: parseDuration(config.jwt.refreshExpiresIn),
    },
  });

  return { accessToken, refreshToken };
}

export async function revokeRefreshToken(
  userId: string,
  entityType: "voter" | "admin"
): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: {
      ...(entityType === "voter" ? { voterId: userId } : { adminId: userId }),
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
}
