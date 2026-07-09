# SECURITY.md — EVS Threat Model

## What this system protects against

### Identity fraud at registration
- OTP via email proves control of the registered email address.
- Government ID is never stored in plaintext — only `keccak256(govId + email + random_salt)` is stored off-chain and the `identityHash` is anchored on-chain.
- Even if the database is breached, raw government IDs cannot be recovered.

### Double voting
- **DB layer**: `UNIQUE(voterId, electionId)` constraint — a second insert fails immediately.
- **Smart contract layer**: `_hasVoted[electionId][identityHash]` mapping — replaying the backend API call cannot cause a second on-chain vote. Even a fully compromised backend cannot produce a second valid transaction for the same identity hash.

### Real-time vote surveillance
- **Commit-reveal scheme**: during the voting window, only `keccak256(candidateId, salt, identityHash)` is stored on-chain. The candidate choice is never visible until the election closes and the admin triggers the reveal batch. This prevents real-time manipulation based on live tallies.
- The backend discards vote salts only after the reveal; until then they are stored encrypted in the DB.

### Voting outside the election window
- The `Election` smart contract enforces `block.timestamp >= startTime && block.timestamp <= endTime` for every `castVote` call. The backend's time check is a first layer; the contract is the authoritative layer.

### Admin privilege abuse
- `addCandidate`, `castVote`, and lifecycle transitions are all protected by `onlyRole(ADMIN_ROLE)` on-chain. A compromised backend server with a non-admin key cannot perform these operations.
- Super-admin invite-only creation: there is no public sign-up path for admins. Invite tokens are single-use and expire after 24 hours.
- Every admin action is logged to both the DB (`AuditLog`) and blockchain events.

### Credential interception
- Temporary passwords are generated in memory, immediately hashed, and the plaintext is sent exactly once via email. It is never persisted.
- Force password change on first login — the temporary password becomes invalid after the first successful reset, even if the email was intercepted.
- JWT access tokens expire in 15 minutes. Refresh tokens are stored server-side and can be individually revoked.

### Physical impersonation at the device
- Webcam liveness detection (blink via eye-aspect-ratio landmark check) rejects a static photo held up to the camera.
- Continuous face embedding comparison during the voting session (every 2–3 seconds) detects if a different person takes over the device.
- Second-face and foreign-object detection (TensorFlow.js COCO-SSD) flags potential assisted voting.
- Lockout is soft (3 retry attempts) to avoid disenfranchising voters with imperfect lighting or background objects; persistent failures are routed to a manual admin review queue rather than a hard block.
- **Raw video frames are never stored or transmitted** — only the encrypted embedding vector.

### Audit verifiability
- Every state-changing action emits a blockchain event. Anyone can replay the chain's event log and recompute the tally independently.
- Merkle-root batch anchoring allows verifying voter registration integrity without putting every record on-chain individually.

---

## Known limitations and open problems

### Coercion resistance
This system **does not** provide full coercion resistance (a known open problem in e-voting research). A coercer standing just outside the webcam frame and instructing the voter what to do cannot be detected. The webcam module detects physical presence at the camera, not coercion off-screen.

Partial mitigation: the system supports re-voting within the window (last vote counts), so a coerced voter can return unaccompanied and change their vote. However, this is not a complete solution.

### Receipt freeness
Voters receive a transaction hash that proves their vote was counted, but **does not reveal their choice**. This reduces vote-buying risk. However, a voter can still choose to reveal their salt and candidateId to a third party to prove their choice — full receipt-freeness (where voters cannot construct such a proof) is an open research problem not solved here.

### Transport security
The system is designed to run over HTTPS in production. Running over plain HTTP in any environment other than a local development machine negates the security of JWT tokens, OTPs, and credentials.

### Smart contract audit
The contracts in this repository have **not been independently audited**. They should undergo a professional security audit before use in a real election. Known classes of Solidity vulnerabilities (reentrancy, integer overflow, access control misconfigurations) have been considered, but formal verification has not been performed.

### Blockchain throughput
On a public chain (e.g., Sepolia/Ethereum mainnet), gas costs and throughput limits can become a bottleneck at scale. The Merkle anchoring feature reduces the number of per-voter on-chain transactions, but vote commitment transactions are still one-per-voter. A permissioned network (e.g., Hyperledger Besu, Polygon PoS) should be evaluated for large-scale deployments.

### Face embedding privacy
Face embeddings are biometric data. They are stored encrypted (AES-256-GCM) and are scheduled for deletion after the election's legal retention period. However, encrypted biometric data at rest carries inherent risk if the encryption key is compromised. Key management should follow your organisation's HSM/KMS policies in a production deployment.

### Gmail SMTP rate limits
Gmail App Passwords are subject to Gmail's sending rate limits. For high-volume elections, a dedicated transactional email service (SendGrid, AWS SES, Mailgun) should be used.

---

## Implementation security notes

### CSRF
This API uses stateless JSON Web Token (JWT) authentication. Tokens are sent via the `Authorization` request header — not via cookies. CSRF attacks exploit cookie-based session authentication and are **not applicable** to header-based token APIs: a cross-origin attacker cannot read a JWT from `localStorage` (blocked by the Same-Origin Policy) and cannot forge a valid `Authorization` header. Cookie-based auth is explicitly not used in this system.

### Refresh token storage
Refresh tokens are stored in `localStorage`. This is simpler to implement but is vulnerable to XSS attacks — a successful XSS could extract the refresh token. For production deployments with high security requirements, evaluate storing refresh tokens in `httpOnly` cookies (which are inaccessible to JavaScript) and implementing a CSRF double-submit cookie pattern in addition.

### Admin invite URL
Admin invite tokens are passed as query string parameters. URL query parameters may appear in browser history, server access logs, and `Referer` headers. The token is single-use and expires after 24 hours, which significantly limits the exposure window. For environments with strict audit log policies, post the token in the request body from a dedicated invite-acceptance page instead.
