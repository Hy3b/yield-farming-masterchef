const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const { ethers, artifacts } = hre;
  const signers = await ethers.getSigners();
  const deployer = signers[0];

  console.log("Deploying contracts with:", deployer.address);

  const cap = ethers.parseEther("100000000"); // 100,000,000 FARM
  const RewardToken = await ethers.getContractFactory("RewardToken");
  const rewardToken = await RewardToken.deploy(cap);
  await rewardToken.waitForDeployment();
  const rewardTokenAddress = await rewardToken.getAddress();

  const MockLPToken = await ethers.getContractFactory("MockLPToken");
  const lp1 = await MockLPToken.deploy("FARM-ETH LP", "LP1");
  await lp1.waitForDeployment();
  const lp1Address = await lp1.getAddress();

  const lp2 = await MockLPToken.deploy("FARM-USDT LP", "LP2");
  await lp2.waitForDeployment();
  const lp2Address = await lp2.getAddress();

  const latestBlock = await ethers.provider.getBlock("latest");
  const startTime = latestBlock.timestamp;
  const rewardPerSecond = ethers.parseEther("0.01"); // 0.01 FARM/sec (~864 FARM/day)

  const MasterChef = await ethers.getContractFactory("MasterChef");
  const masterChef = await MasterChef.deploy(rewardTokenAddress, rewardPerSecond, startTime);
  await masterChef.waitForDeployment();
  const masterChefAddress = await masterChef.getAddress();

  // Transfer RewardToken ownership to MasterChef so it can mint rewards
  await (await rewardToken.transferOwnership(masterChefAddress)).wait();

  // Register initial pools (allocPoint 1000 and 500)
  await (await masterChef.add(1000, lp1Address, false)).wait();
  await (await masterChef.add(500, lp2Address, false)).wait();

  // Mint 1000 mock LP of each type to the first 3 accounts for quick testing
  const initialMint = ethers.parseEther("1000");
  const recipients = signers.slice(0, 3);
  for (const account of recipients) {
    await (await lp1.mint(account.address, initialMint)).wait();
    await (await lp2.mint(account.address, initialMint)).wait();
  }

  const network = await ethers.provider.getNetwork();
  const masterChefArtifact = await artifacts.readArtifact("MasterChef");
  const rewardTokenArtifact = await artifacts.readArtifact("RewardToken");
  const lpArtifact = await artifacts.readArtifact("MockLPToken");

  const exportData = {
    chainId: Number(network.chainId),
    masterChef: {
      address: masterChefAddress,
      abi: masterChefArtifact.abi,
    },
    rewardToken: {
      address: rewardTokenAddress,
      abi: rewardTokenArtifact.abi,
    },
    lpTokens: [
      { address: lp1Address, symbol: "LP1" },
      { address: lp2Address, symbol: "LP2" },
    ],
    lpAbi: lpArtifact.abi,
  };

  const outDir = path.join(__dirname, "..", "frontend", "src");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "contracts.json");
  fs.writeFileSync(outPath, JSON.stringify(exportData, null, 2));

  console.log("RewardToken (FARM):", rewardTokenAddress);
  console.log("MockLPToken LP1:   ", lp1Address);
  console.log("MockLPToken LP2:   ", lp2Address);
  console.log("MasterChef:        ", masterChefAddress);
  console.log("Exported ABI/addresses to:", outPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
