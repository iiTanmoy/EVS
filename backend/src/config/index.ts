import dotenv from "dotenv";
dotenv.config();

function required(key: string): string {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required env var: ${key}`);
  return val;
}

export const config = {
  port: parseInt(process.env.PORT || "4000", 10),
  nodeEnv: process.env.NODE_ENV || "development",

  jwt: {
    accessSecret: required("JWT_ACCESS_SECRET"),
    refreshSecret: required("JWT_REFRESH_SECRET"),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m",
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
  },

  smtp: {
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: parseInt(process.env.SMTP_PORT || "465", 10),
    user: required("SMTP_USER"),
    pass: required("SMTP_PASS"),
    from: process.env.SMTP_FROM || process.env.SMTP_USER!,
  },

  blockchain: {
    rpcUrl: process.env.BLOCKCHAIN_RPC_URL || "http://127.0.0.1:8545",
    chainId: parseInt(process.env.BLOCKCHAIN_CHAIN_ID || "31337", 10),
    adminPrivateKey: required("BLOCKCHAIN_ADMIN_PRIVATE_KEY"),
    voterRegistryAddress: required("VOTER_REGISTRY_ADDRESS"),
    electionAddress: required("ELECTION_CONTRACT_ADDRESS"),
  },

  faceEmbedding: {
    encryptionKey: required("FACE_EMBEDDING_ENCRYPTION_KEY"),
    similarityThreshold: parseFloat(process.env.FACE_SIMILARITY_THRESHOLD || "0.85"),
  },

  otp: {
    expiryMinutes: 5,
    maxResends: 3,
    rateLimitSeconds: 60,
  },

  cors: {
    origin: process.env.CORS_ORIGIN || "http://localhost:5173",
  },
};
