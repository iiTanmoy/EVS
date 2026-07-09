import { ethers } from "hardhat";
import * as fs from "fs";
import * as path from "path";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying contracts with account:", deployer.address);

  const VoterRegistry = await ethers.getContractFactory("VoterRegistry");
  const registry = await VoterRegistry.deploy(deployer.address);
  await registry.waitForDeployment();
  const registryAddress = await registry.getAddress();
  console.log("VoterRegistry deployed to:", registryAddress);

  const ElectionFactory = await ethers.getContractFactory("Election");
  const election = await ElectionFactory.deploy(deployer.address);
  await election.waitForDeployment();
  const electionAddress = await election.getAddress();
  console.log("Election deployed to:", electionAddress);

  // Write addresses to a JSON file for the backend to consume
  const deploymentInfo = {
    network: (await ethers.provider.getNetwork()).name,
    chainId: (await ethers.provider.getNetwork()).chainId.toString(),
    deployedAt: new Date().toISOString(),
    contracts: {
      VoterRegistry: registryAddress,
      Election: electionAddress,
    },
    deployer: deployer.address,
  };

  const outPath = path.join(__dirname, "../../backend/src/config/deployments.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(deploymentInfo, null, 2));
  console.log("Deployment info written to:", outPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
