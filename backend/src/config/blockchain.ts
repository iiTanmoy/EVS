import { ethers } from "ethers";
import { config } from "./index";
import * as fs from "fs";
import * as path from "path";

let _provider: ethers.JsonRpcProvider | null = null;
let _wallet: ethers.Wallet | null = null;

export function getProvider(): ethers.JsonRpcProvider {
  if (!_provider) {
    _provider = new ethers.JsonRpcProvider(config.blockchain.rpcUrl, {
      chainId: config.blockchain.chainId,
      name: "evs-network",
    });
  }
  return _provider;
}

export function getAdminWallet(): ethers.Wallet {
  if (!_wallet) {
    _wallet = new ethers.Wallet(config.blockchain.adminPrivateKey, getProvider());
  }
  return _wallet;
}

function loadAbi(contractName: string): ethers.InterfaceAbi {
  // Try loading from compiled artifacts
  const artifactPath = path.resolve(
    __dirname,
    `../../../../contracts/artifacts/contracts/${contractName}.sol/${contractName}.json`
  );
  if (fs.existsSync(artifactPath)) {
    const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf-8"));
    return artifact.abi;
  }
  throw new Error(`ABI not found for ${contractName}. Run 'npm run compile' in /contracts first.`);
}

export function getVoterRegistryContract(): ethers.Contract {
  return new ethers.Contract(
    config.blockchain.voterRegistryAddress,
    loadAbi("VoterRegistry"),
    getAdminWallet()
  );
}

export function getElectionContract(): ethers.Contract {
  return new ethers.Contract(
    config.blockchain.electionAddress,
    loadAbi("Election"),
    getAdminWallet()
  );
}
