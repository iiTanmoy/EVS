# EVS — Blockchain-Based Secure Online Election System

A production-quality, full-stack electronic voting system with:
- **Commit-reveal voting** on-chain (no real-time vote surveillance)
- **OTP-verified registration** with zero plaintext PII on-chain
- **Webcam liveness & proctoring** during voting
- **Immutable audit trail** anchored to the blockchain
- **Role-based access control** at UI, API, and smart-contract layers

---

## Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18 + Vite + TypeScript + Tailwind CSS |
| Backend | Node.js + Express + TypeScript |
| Database | PostgreSQL via Prisma ORM |
| Blockchain | Solidity 0.8.24 on Hardhat (dev) / Sepolia (prod) |
| Auth | JWT (access + refresh) + bcrypt + OTP via Nodemailer |
| Real-time | Socket.IO |
| Face verification | face-api.js + TensorFlow.js COCO-SSD |

---

## Folder Structure

```
EVS/
├── contracts/          # Solidity smart contracts + Hardhat tests
│   ├── contracts/
│   │   ├── VoterRegistry.sol
│   │   └── Election.sol
│   ├── test/
│   │   └── Election.test.ts
│   └── scripts/deploy.ts
├── backend/            # Express API server
│   └── src/
│       ├── config/     # DB, blockchain, app config
│       ├── middleware/ # Auth, validation, rate-limit
│       ├── routes/     # auth, vote, admin, verify, public
│       ├── services/   # email, blockchain, face encryption
│       └── utils/      # JWT helpers
├── frontend/           # React + Vite app
│   └── src/
│       ├── pages/      # Landing, Register, VoterDashboard, AdminDashboard, ...
│       ├── components/ # Navbar, ProtectedRoute, WebcamVerification
│       ├── store/      # AuthContext
│       └── services/   # Axios API client
└── prisma/
    └── schema.prisma
```

---

## Prerequisites

- Node.js >= 18
- PostgreSQL (local or Docker)
- A Gmail account with an [App Password](https://support.google.com/accounts/answer/185833) configured

---

## Setup

### 1. Clone & environment

```bash
git clone <repo>
cd EVS
cp .env.example .env
# Fill in .env — see comments in the file. Especially:
#   DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET
#   SMTP_USER, SMTP_PASS
#   FACE_EMBEDDING_ENCRYPTION_KEY (64-char hex: openssl rand -hex 32)
```

### 2. Contracts (Hardhat local node)

```bash
cd contracts
npm install
npm run compile

# Terminal 1: start local blockchain
npx hardhat node

# Terminal 2: deploy contracts
npm run deploy:local
# writes backend/src/config/deployments.json with contract addresses
# copy the addresses into your .env:
#   VOTER_REGISTRY_ADDRESS=0x...
#   ELECTION_CONTRACT_ADDRESS=0x...
```

### 3. Backend

```bash
cd backend
npm install

# Ensure PostgreSQL is running and DATABASE_URL is set
npx prisma migrate dev --name init
npx prisma generate

npm run dev   # starts on http://localhost:4000
```

### 4. Frontend

```bash
cd frontend
npm install

# Download face-api.js models into public/models/
# (tiny_face_detector, face_landmark_68_tiny, face_recognition models)
# See: https://github.com/justadudewhohacks/face-api.js/tree/master/weights

npm run dev   # starts on http://localhost:5173
```

### 5. Seed a super-admin

```bash
cd backend
npx ts-node prisma/seed.ts
```

Or manually insert via psql with a bcrypt-hashed password.

---

## Running Tests (Contracts)

```bash
cd contracts
npm test
```

Tests cover:
- Duplicate vote prevention (on-chain revert)
- Voting outside election window (on-chain revert)
- Unauthorized admin action (on-chain revert via AccessControl)
- Full commit-reveal cycle
- Election lifecycle state-machine transitions

---

## Deploy to Sepolia Testnet

1. Set `BLOCKCHAIN_RPC_URL` (Alchemy/Infura Sepolia URL) and `DEPLOYER_PRIVATE_KEY` in `.env`
2. Fund the deployer address with Sepolia ETH
3. `cd contracts && npm run deploy:sepolia`
4. Update `VOTER_REGISTRY_ADDRESS` and `ELECTION_CONTRACT_ADDRESS` in `.env`

---

## Environment Variables Reference

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_ACCESS_SECRET` | Secret for signing access tokens (min 32 chars) |
| `JWT_REFRESH_SECRET` | Secret for signing refresh tokens |
| `JWT_ACCESS_EXPIRES_IN` | Access token TTL (default `15m`) |
| `JWT_REFRESH_EXPIRES_IN` | Refresh token TTL (default `7d`) |
| `SMTP_HOST` | SMTP server (default `smtp.gmail.com`) |
| `SMTP_PORT` | SMTP port (default `465`) |
| `SMTP_USER` | Gmail address |
| `SMTP_PASS` | Gmail App Password |
| `BLOCKCHAIN_RPC_URL` | JSON-RPC URL for the EVM network |
| `BLOCKCHAIN_CHAIN_ID` | Chain ID (31337 = Hardhat local) |
| `BLOCKCHAIN_ADMIN_PRIVATE_KEY` | Admin wallet private key for contract calls |
| `VOTER_REGISTRY_ADDRESS` | Deployed VoterRegistry contract address |
| `ELECTION_CONTRACT_ADDRESS` | Deployed Election contract address |
| `FACE_EMBEDDING_ENCRYPTION_KEY` | 64-char hex AES-256 key for embedding encryption |
| `FACE_SIMILARITY_THRESHOLD` | Cosine similarity pass threshold (default `0.85`) |
| `CORS_ORIGIN` | Frontend origin for CORS |
| `FRONTEND_URL` | Frontend base URL (for invite links) |