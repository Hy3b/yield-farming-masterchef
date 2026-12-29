const hre = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

async function main() {
  const { ethers } = hre;
  const [, alice, bob] = await ethers.getSigners();

  const RewardToken = await ethers.getContractFactory("RewardToken");
  const rewardToken = await RewardToken.deploy(ethers.parseEther("100000000"));
  await rewardToken.waitForDeployment();

  const MockLPToken = await ethers.getContractFactory("MockLPToken");
  const lp1 = await MockLPToken.deploy("FARM-ETH LP", "LP1");
  await lp1.waitForDeployment();

  const latestBlock = await ethers.provider.getBlock("latest");
  const rewardPerSecond = ethers.parseEther("1");
  const MasterChef = await ethers.getContractFactory("MasterChef");
  const masterChef = await MasterChef.deploy(
    await rewardToken.getAddress(),
    rewardPerSecond,
    latestBlock.timestamp
  );
  await masterChef.waitForDeployment();

  await (await rewardToken.transferOwnership(await masterChef.getAddress())).wait();
  await (await masterChef.add(1000, await lp1.getAddress(), false)).wait();

  const aliceStake = ethers.parseEther("100");
  const bobStake = ethers.parseEther("300");
  const chefAddr = await masterChef.getAddress();

  await (await lp1.mint(alice.address, aliceStake)).wait();
  await (await lp1.mint(bob.address, bobStake)).wait();
  await (await lp1.connect(alice).approve(chefAddr, aliceStake)).wait();
  await (await lp1.connect(bob).approve(chefAddr, bobStake)).wait();

  await (await masterChef.connect(alice).deposit(0, aliceStake)).wait();
  await (await masterChef.connect(bob).deposit(0, bobStake)).wait();

  await time.increase(100);

  const alicePending = await masterChef.pendingReward(0, alice.address);
  const bobPending = await masterChef.pendingReward(0, bob.address);

  await (await masterChef.connect(alice).harvest(0)).wait();
  await (await masterChef.connect(bob).harvest(0)).wait();

  const aliceBalance = await rewardToken.balanceOf(alice.address);
  const bobBalance = await rewardToken.balanceOf(bob.address);

  console.table([
    {
      User: "Alice",
      "Staked LP": ethers.formatEther(aliceStake),
      "Pending before harvest": Number(ethers.formatEther(alicePending)).toFixed(4),
      "FARM after harvest": Number(ethers.formatEther(aliceBalance)).toFixed(4),
    },
    {
      User: "Bob",
      "Staked LP": ethers.formatEther(bobStake),
      "Pending before harvest": Number(ethers.formatEther(bobPending)).toFixed(4),
      "FARM after harvest": Number(ethers.formatEther(bobBalance)).toFixed(4),
    },
  ]);

  const ratio = Number(ethers.formatEther(bobBalance)) / Number(ethers.formatEther(aliceBalance));
  console.log(`Bob / Alice reward ratio: ${ratio.toFixed(2)}x (expected ~3x)`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
