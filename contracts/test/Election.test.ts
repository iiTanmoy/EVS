import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { Election, VoterRegistry } from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("VoterRegistry", () => {
  let registry: VoterRegistry;
  let superAdmin: HardhatEthersSigner;
  let admin: HardhatEthersSigner;
  let voter1: HardhatEthersSigner;
  let nonAdmin: HardhatEthersSigner;

  const identityHash1 = ethers.keccak256(ethers.toUtf8Bytes("voter1-identity"));
  const identityHash2 = ethers.keccak256(ethers.toUtf8Bytes("voter2-identity"));

  beforeEach(async () => {
    [superAdmin, admin, voter1, nonAdmin] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("VoterRegistry");
    registry = await Factory.deploy(superAdmin.address);
    await registry.waitForDeployment();
    const ADMIN_ROLE = await registry.ADMIN_ROLE();
    await registry.connect(superAdmin).grantRole(ADMIN_ROLE, admin.address);
  });

  it("registers a voter with correct identity hash", async () => {
    await registry.connect(admin).registerVoter(identityHash1, voter1.address);
    expect(await registry.isRegistered(identityHash1)).to.equal(true);
    expect(await registry.getVoterAddress(identityHash1)).to.equal(voter1.address);
  });

  it("reverts on duplicate registration", async () => {
    await registry.connect(admin).registerVoter(identityHash1, voter1.address);
    await expect(
      registry.connect(admin).registerVoter(identityHash1, voter1.address)
    ).to.be.revertedWithCustomError(registry, "AlreadyRegistered");
  });

  it("reverts when non-admin tries to register a voter", async () => {
    await expect(
      registry.connect(nonAdmin).registerVoter(identityHash1, voter1.address)
    ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
  });

  it("anchors a Merkle root", async () => {
    const root = ethers.keccak256(ethers.toUtf8Bytes("merkle-root-1"));
    await registry.connect(admin).anchorMerkleRoot(root, 100);
    expect(await registry.getMerkleRootCount()).to.equal(1);
    expect(await registry.merkleRoots(0)).to.equal(root);
  });

  it("super-admin can revoke a voter", async () => {
    await registry.connect(admin).registerVoter(identityHash1, voter1.address);
    await registry.connect(superAdmin).revokeVoter(identityHash1);
    expect(await registry.isRegistered(identityHash1)).to.equal(false);
  });

  it("non-super-admin cannot revoke a voter", async () => {
    await registry.connect(admin).registerVoter(identityHash1, voter1.address);
    await expect(
      registry.connect(admin).revokeVoter(identityHash1)
    ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
  });
});

describe("Election", () => {
  let election: Election;
  let superAdmin: HardhatEthersSigner;
  let admin: HardhatEthersSigner;
  let nonAdmin: HardhatEthersSigner;

  const identityHash1 = ethers.keccak256(ethers.toUtf8Bytes("voter1-identity"));
  const identityHash2 = ethers.keccak256(ethers.toUtf8Bytes("voter2-identity"));

  let electionId: bigint;
  let candidateId: bigint;
  let startTime: number;
  let endTime: number;

  beforeEach(async () => {
    [superAdmin, admin, nonAdmin] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("Election");
    election = await Factory.deploy(superAdmin.address);
    await election.waitForDeployment();

    const ADMIN_ROLE = await election.ADMIN_ROLE();
    await election.connect(superAdmin).grantRole(ADMIN_ROLE, admin.address);

    const now = await time.latest();
    startTime = now + 60;
    endTime = now + 3600;

    const tx = await election.connect(admin).createElection("Test Election", "Description", startTime, endTime);
    const receipt = await tx.wait();
    const event = receipt?.logs.find((l) => {
      try {
        return election.interface.parseLog(l as any)?.name === "ElectionCreated";
      } catch { return false; }
    });
    const parsed = election.interface.parseLog(event as any);
    electionId = parsed!.args[0] as bigint;

    const addTx = await election.connect(admin).addCandidate(electionId, "Alice", "Party A", "Ward 1");
    const addReceipt = await addTx.wait();
    const addEvent = addReceipt?.logs.find((l) => {
      try { return election.interface.parseLog(l as any)?.name === "CandidateAdded"; }
      catch { return false; }
    });
    const addParsed = election.interface.parseLog(addEvent as any);
    candidateId = addParsed!.args[1] as bigint;
  });

  // ─── Lifecycle state machine ────────────────────────────────────────────

  it("election starts in DRAFT state", async () => {
    expect(await election.getElectionState(electionId)).to.equal(0); // DRAFT
  });

  it("transitions: DRAFT → OPEN → CLOSED → TALLIED → PUBLISHED", async () => {
    await election.connect(admin).openElection(electionId);
    expect(await election.getElectionState(electionId)).to.equal(1); // OPEN

    await election.connect(admin).closeElection(electionId);
    expect(await election.getElectionState(electionId)).to.equal(2); // CLOSED

    await election.connect(admin).finalizeElection(electionId);
    expect(await election.getElectionState(electionId)).to.equal(3); // TALLIED

    await election.connect(admin).publishElection(electionId);
    expect(await election.getElectionState(electionId)).to.equal(4); // PUBLISHED
  });

  it("reverts on invalid state transition (DRAFT → CLOSED)", async () => {
    await expect(election.connect(admin).closeElection(electionId))
      .to.be.revertedWithCustomError(election, "InvalidStateTransition");
  });

  // ─── Candidate management RBAC ─────────────────────────────────────────

  it("non-admin cannot add a candidate (on-chain enforcement)", async () => {
    await expect(
      election.connect(nonAdmin).addCandidate(electionId, "Bob", "Party B", "Ward 2")
    ).to.be.revertedWithCustomError(election, "AccessControlUnauthorizedAccount");
  });

  it("cannot add candidates after DRAFT state", async () => {
    await election.connect(admin).openElection(electionId);
    await expect(
      election.connect(admin).addCandidate(electionId, "Bob", "Party B", "Ward 2")
    ).to.be.revertedWith("Candidates can only be added in DRAFT state");
  });

  // ─── Voting window enforcement ──────────────────────────────────────────

  it("reverts castVote when election is not OPEN", async () => {
    const salt = ethers.randomBytes(32);
    const commitment = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["uint256", "bytes32", "bytes32"],
        [candidateId, salt, identityHash1]
      )
    );
    await expect(
      election.connect(admin).castVote(electionId, identityHash1, commitment)
    ).to.be.revertedWithCustomError(election, "VotingNotOpen");
  });

  it("reverts castVote when voting window has not started yet", async () => {
    await election.connect(admin).openElection(electionId);
    // startTime is 60 seconds in the future — we haven't advanced time
    const salt = ethers.randomBytes(32);
    const commitment = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["uint256", "bytes32", "bytes32"],
        [candidateId, salt, identityHash1]
      )
    );
    await expect(
      election.connect(admin).castVote(electionId, identityHash1, commitment)
    ).to.be.revertedWithCustomError(election, "VotingNotOpen");
  });

  it("reverts castVote after election window ends", async () => {
    await election.connect(admin).openElection(electionId);
    await time.increaseTo(endTime + 1);
    const salt = ethers.randomBytes(32);
    const commitment = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["uint256", "bytes32", "bytes32"],
        [candidateId, salt, identityHash1]
      )
    );
    await expect(
      election.connect(admin).castVote(electionId, identityHash1, commitment)
    ).to.be.revertedWithCustomError(election, "VotingNotOpen");
  });

  // ─── Duplicate voting prevention ────────────────────────────────────────

  it("prevents double-voting (same identityHash)", async () => {
    await election.connect(admin).openElection(electionId);
    await time.increaseTo(startTime + 1);

    const salt = ethers.randomBytes(32);
    const commitment = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["uint256", "bytes32", "bytes32"],
        [candidateId, salt, identityHash1]
      )
    );

    await election.connect(admin).castVote(electionId, identityHash1, commitment);

    await expect(
      election.connect(admin).castVote(electionId, identityHash1, commitment)
    ).to.be.revertedWithCustomError(election, "AlreadyVoted");
  });

  // ─── Commit-reveal scheme ───────────────────────────────────────────────

  it("full commit-reveal cycle increments tally correctly", async () => {
    await election.connect(admin).openElection(electionId);
    await time.increaseTo(startTime + 1);

    const salt1 = ethers.id("salt-voter1");
    const salt2 = ethers.id("salt-voter2");

    const commitment1 = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["uint256", "bytes32", "bytes32"],
        [candidateId, salt1, identityHash1]
      )
    );
    const commitment2 = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["uint256", "bytes32", "bytes32"],
        [candidateId, salt2, identityHash2]
      )
    );

    await election.connect(admin).castVote(electionId, identityHash1, commitment1);
    await election.connect(admin).castVote(electionId, identityHash2, commitment2);
    await election.connect(admin).closeElection(electionId);

    await election.connect(admin).revealVote(electionId, identityHash1, candidateId, salt1);
    await election.connect(admin).revealVote(electionId, identityHash2, candidateId, salt2);

    expect(await election.getVoteTally(electionId, candidateId)).to.equal(2n);
  });

  it("reverts reveal with wrong salt (tampered commitment)", async () => {
    await election.connect(admin).openElection(electionId);
    await time.increaseTo(startTime + 1);

    const salt = ethers.id("real-salt");
    const wrongSalt = ethers.id("wrong-salt");
    const commitment = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["uint256", "bytes32", "bytes32"],
        [candidateId, salt, identityHash1]
      )
    );

    await election.connect(admin).castVote(electionId, identityHash1, commitment);
    await election.connect(admin).closeElection(electionId);

    await expect(
      election.connect(admin).revealVote(electionId, identityHash1, candidateId, wrongSalt)
    ).to.be.revertedWithCustomError(election, "InvalidCommitment");
  });

  it("reverts double-reveal", async () => {
    await election.connect(admin).openElection(electionId);
    await time.increaseTo(startTime + 1);

    const salt = ethers.id("salt-voter1");
    const commitment = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["uint256", "bytes32", "bytes32"],
        [candidateId, salt, identityHash1]
      )
    );

    await election.connect(admin).castVote(electionId, identityHash1, commitment);
    await election.connect(admin).closeElection(electionId);
    await election.connect(admin).revealVote(electionId, identityHash1, candidateId, salt);

    await expect(
      election.connect(admin).revealVote(electionId, identityHash1, candidateId, salt)
    ).to.be.revertedWithCustomError(election, "AlreadyRevealed");
  });

  // ─── Reveal only during CLOSED state ────────────────────────────────────

  it("reverts revealVote when election is still OPEN", async () => {
    await election.connect(admin).openElection(electionId);
    await time.increaseTo(startTime + 1);

    const salt = ethers.id("salt");
    const commitment = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["uint256", "bytes32", "bytes32"],
        [candidateId, salt, identityHash1]
      )
    );
    await election.connect(admin).castVote(electionId, identityHash1, commitment);

    await expect(
      election.connect(admin).revealVote(electionId, identityHash1, candidateId, salt)
    ).to.be.revertedWithCustomError(election, "RevealNotOpen");
  });
});
