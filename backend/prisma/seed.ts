/**
 * Seeds a SUPER_ADMIN account.
 * Run: npx ts-node prisma/seed.ts
 *
 * Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD env vars, or use the defaults below (dev only).
 */
import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL || "superadmin@evs.local";
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!password) {
    console.error("Set SEED_ADMIN_PASSWORD env var before seeding.");
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const admin = await prisma.admin.upsert({
    where: { email },
    update: { passwordHash, role: "SUPER_ADMIN", active: true },
    create: { email, passwordHash, role: "SUPER_ADMIN", active: true },
  });

  console.log(`Super-admin seeded: ${admin.email} (id: ${admin.id})`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
