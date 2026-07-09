import { ethers } from "ethers";
import { getVoterRegistryContract, getElectionContract } from "../config/blockchain";
import { prisma } from "../config/prisma";

export async function registerVoterOnChain(
  identityHash: string,
  voterAddress: string
): Promise<string> {
  const registry = getVoterRegistryContract();
  const tx = await registry.registerVoter(identityHash, voterAddress);
  const receipt = await tx.wait();
  return receipt.hash;
}

export async function castVoteOnChain(
  electionChainId: number,
  identityHash: string,
  commitment: string
): Promise<string> {
  const contract = getElectionContract();
  const tx = await contract.castVote(electionChainId, identityHash, commitment);
  const receipt = await tx.wait();
  return receipt.hash;
}

export async function revealVoteOnChain(
  electionChainId: number,
  identityHash: string,
  candidateChainId: number,
  salt: string
): Promise<string> {
  const contract = getElectionContract();
  const tx = await contract.revealVote(electionChainId, identityHash, candidateChainId, salt);
  const receipt = await tx.wait();
  return receipt.hash;
}

export async function createElectionOnChain(
  title: string,
  description: string,
  startTime: number,
  endTime: number
): Promise<{ txHash: string; chainId: number }> {
  const contract = getElectionContract();
  const tx = await contract.createElection(title, description, startTime, endTime);
  const receipt = await tx.wait();

  const iface = contract.interface;
  const log = receipt.logs.find((l: ethers.Log) => {
    try { return iface.parseLog(l)?.name === "ElectionCreated"; }
    catch { return false; }
  });
  const parsed = iface.parseLog(log!);
  return { txHash: receipt.hash, chainId: Number(parsed!.args[0]) };
}

export async function addCandidateOnChain(
  electionChainId: number,
  name: string,
  party: string,
  constituency: string
): Promise<{ txHash: string; chainId: number }> {
  const contract = getElectionContract();
  const tx = await contract.addCandidate(electionChainId, name, party, constituency);
  const receipt = await tx.wait();

  const iface = contract.interface;
  const log = receipt.logs.find((l: ethers.Log) => {
    try { return iface.parseLog(l)?.name === "CandidateAdded"; }
    catch { return false; }
  });
  const parsed = iface.parseLog(log!);
  return { txHash: receipt.hash, chainId: Number(parsed!.args[1]) };
}

export async function openElectionOnChain(electionChainId: number): Promise<string> {
  const contract = getElectionContract();
  const tx = await contract.openElection(electionChainId);
  const receipt = await tx.wait();
  return receipt.hash;
}

export async function closeElectionOnChain(electionChainId: number): Promise<string> {
  const contract = getElectionContract();
  const tx = await contract.closeElection(electionChainId);
  const receipt = await tx.wait();
  return receipt.hash;
}

export async function finalizeElectionOnChain(electionChainId: number): Promise<string> {
  const contract = getElectionContract();
  const tx = await contract.finalizeElection(electionChainId);
  const receipt = await tx.wait();
  return receipt.hash;
}

export async function publishElectionOnChain(electionChainId: number): Promise<string> {
  const contract = getElectionContract();
  const tx = await contract.publishElection(electionChainId);
  const receipt = await tx.wait();
  return receipt.hash;
}

/**
 * Anchors a Merkle root of all registered voter identity hashes on-chain.
 */
export async function anchorVoterMerkleRoot(): Promise<string> {
  const { MerkleTree } = await import("merkletreejs");
  const voters = await prisma.voter.findMany({
    where: { isVerified: true },
    select: { identityHash: true },
  });

  if (voters.length === 0) return "";

  const leaves = voters.map((v: { identityHash: string }) => Buffer.from(v.identityHash.slice(2), "hex"));
  const tree = new MerkleTree(leaves, (d: Buffer) => {
    const hash = ethers.keccak256(d);
    return Buffer.from(hash.slice(2), "hex");
  });
  const root = "0x" + tree.getRoot().toString("hex");

  const registry = getVoterRegistryContract();
  const tx = await registry.anchorMerkleRoot(root, voters.length);
  const receipt = await tx.wait();
  return receipt.hash;
}
