// Shared types that mirror the Prisma schema enums.
// These are used before `prisma generate` runs so we don't depend on @prisma/client at compile time.

export type Role = "VOTER" | "ADMIN" | "SUPER_ADMIN";
export type ElectionStatus = "DRAFT" | "OPEN" | "CLOSED" | "TALLIED" | "PUBLISHED";
export type OtpPurpose = "REGISTRATION" | "LOGIN";
