const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

describe("MasterChef Yield Farming", function () {
  const CAP = ethers.parseEther("100000000"); // 100M FARM
  const REWARD_PER_SECOND = ethers.parseEther("1"); // 1 FARM/sec
  const ALLOC_POOL_0 = 1000n;
  const ALLOC_POOL_1 = 500n;
  const TOTAL_ALLOC = ALLOC_POOL_0 + ALLOC_POOL_1;

  async function deployFarmFixture() {
    const [owner, alice, bob, carol] = await ethers.getSigners();

    const RewardToken = await ethers.getContractFactory("RewardToken");
    const rewardToken = await RewardToken.deploy(CAP);

    const MockLPToken = await ethers.getContractFactory("MockLPToken");
    const lp1 = await MockLPToken.deploy("FARM-ETH LP", "LP1");
    const lp2 = await MockLPToken.deploy("FARM-USDT LP", "LP2");

    const now = await time.latest();
    const startTime = now;

    const MasterChef = await ethers.getContractFactory("MasterChef");
    const masterChef = await MasterChef.deploy(
      await rewardToken.getAddress(),
      REWARD_PER_SECOND,
      startTime
    );

    await rewardToken.transferOwnership(await masterChef.getAddress());
    await masterChef.add(ALLOC_POOL_0, await lp1.getAddress(), false);
    await masterChef.add(ALLOC_POOL_1, await lp2.getAddress(), false);

    const mintAmount = ethers.parseEther("10000");
    for (const user of [alice, bob, carol]) {
      await lp1.mint(user.address, mintAmount);
      await lp2.mint(user.address, mintAmount);
      await lp1.connect(user).approve(await masterChef.getAddress(), mintAmount);
      await lp2.connect(user).approve(await masterChef.getAddress(), mintAmount);
    }

    return { owner, alice, bob, carol, rewardToken, lp1, lp2, masterChef, startTime };
  }

  describe("Deployment & Access Control", function () {
    it("sets RewardToken owner to MasterChef, pool count, and totalAllocPoint", async function () {
      const { masterChef, rewardToken } = await loadFixture(deployFarmFixture);

      expect(await rewardToken.owner()).to.equal(await masterChef.getAddress());
      expect(await masterChef.poolLength()).to.equal(2n);
      expect(await masterChef.totalAllocPoint()).to.equal(TOTAL_ALLOC);
      expect(await masterChef.rewardPerSecond()).to.equal(REWARD_PER_SECOND);
    });

    it("reverts when adding a duplicate LP token", async function () {
      const { masterChef, lp1 } = await loadFixture(deployFarmFixture);

      await expect(
        masterChef.add(500, await lp1.getAddress(), false)
      ).to.be.revertedWith("MasterChef: pool already exists");
    });

    it("reverts when non-owner calls admin functions or mint", async function () {
      const { alice, masterChef, rewardToken, lp1 } = await loadFixture(deployFarmFixture);

      await expect(
        masterChef.connect(alice).add(100, await lp1.getAddress(), false)
      ).to.be.revertedWithCustomError(masterChef, "OwnableUnauthorizedAccount");

      await expect(
        masterChef.connect(alice).set(0, 200, false)
      ).to.be.revertedWithCustomError(masterChef, "OwnableUnauthorizedAccount");

      await expect(
        masterChef.connect(alice).updateRewardPerSecond(ethers.parseEther("2"))
      ).to.be.revertedWithCustomError(masterChef, "OwnableUnauthorizedAccount");

      await expect(
        rewardToken.connect(alice).mint(alice.address, ethers.parseEther("10"))
      ).to.be.revertedWithCustomError(rewardToken, "OwnableUnauthorizedAccount");
    });
  });

  describe("Reward Accrual & Distribution", function () {
    it("accrues expected pending reward for a single staker over 100s", async function () {
      const { alice, masterChef } = await loadFixture(deployFarmFixture);
      const stakeAmount = ethers.parseEther("100");

      await masterChef.connect(alice).deposit(0, stakeAmount);
      await time.increase(100);

      const expected = (100n * REWARD_PER_SECOND * ALLOC_POOL_0) / TOTAL_ALLOC;
      const pending = await masterChef.pendingReward(0, alice.address);

      expect(pending).to.be.closeTo(expected, ethers.parseEther("2"));
    });

    it("splits rewards 1:3 when two users stake in 1:3 ratio from the same start time", async function () {
      const { alice, bob, rewardToken, lp1 } = await loadFixture(deployFarmFixture);

      const now = await time.latest();
      const futureStart = now + 100;

      const MasterChef = await ethers.getContractFactory("MasterChef");
      const RewardToken = await ethers.getContractFactory("RewardToken");
      const rt = await RewardToken.deploy(CAP);
      const chef = await MasterChef.deploy(await rt.getAddress(), REWARD_PER_SECOND, futureStart);
      await rt.transferOwnership(await chef.getAddress());
      await chef.add(1000, await lp1.getAddress(), false);

      const aliceStake = ethers.parseEther("100");
      const bobStake = ethers.parseEther("300");
      await lp1.connect(alice).approve(await chef.getAddress(), aliceStake);
      await lp1.connect(bob).approve(await chef.getAddress(), bobStake);

      await chef.connect(alice).deposit(0, aliceStake);
      await chef.connect(bob).deposit(0, bobStake);

      await time.increaseTo(futureStart + 120);

      const alicePending = await chef.pendingReward(0, alice.address);
      const bobPending = await chef.pendingReward(0, bob.address);

      // Total = 120 FARM: Alice gets 30, Bob gets 90
      expect(alicePending).to.equal(ethers.parseEther("30"));
      expect(bobPending).to.equal(ethers.parseEther("90"));
      expect(bobPending).to.equal(alicePending * 3n);
    });

    it("does not grant prior rewards to a user who stakes later", async function () {
      const { alice, bob, masterChef } = await loadFixture(deployFarmFixture);

      await masterChef.connect(alice).deposit(0, ethers.parseEther("100"));
      await time.increase(100);

      await masterChef.connect(bob).deposit(0, ethers.parseEther("100"));

      // Right at Bob's deposit block, Bob has 0 pending while Alice earned the entire 100s window
      expect(await masterChef.pendingReward(0, bob.address)).to.equal(0n);

      const expectedAlice = (100n * REWARD_PER_SECOND * ALLOC_POOL_0) / TOTAL_ALLOC;
      expect(await masterChef.pendingReward(0, alice.address)).to.be.closeTo(
        expectedAlice,
        ethers.parseEther("2")
      );
    });

    it("ignores direct LP token donations when computing shares", async function () {
      const { alice, bob, masterChef, lp1 } = await loadFixture(deployFarmFixture);

      await masterChef.connect(alice).deposit(0, ethers.parseEther("100"));
      // Bob donates LP directly without calling deposit
      await lp1.connect(bob).transfer(await masterChef.getAddress(), ethers.parseEther("500"));

      await time.increase(100);

      const expected = (100n * REWARD_PER_SECOND * ALLOC_POOL_0) / TOTAL_ALLOC;
      expect(await masterChef.pendingReward(0, alice.address)).to.be.closeTo(
        expected,
        ethers.parseEther("2")
      );
    });
  });

  describe("Withdraw, Harvest & EmergencyWithdraw", function () {
    it("reverts if withdraw exceeds staked balance, otherwise returns LP and auto-harvests", async function () {
      const { alice, masterChef, rewardToken, lp1 } = await loadFixture(deployFarmFixture);
      const stakeAmount = ethers.parseEther("100");

      await masterChef.connect(alice).deposit(0, stakeAmount);
      await expect(
        masterChef.connect(alice).withdraw(0, stakeAmount + 1n)
      ).to.be.revertedWith("withdraw: not enough");

      await time.increase(60);
      const lpBefore = await lp1.balanceOf(alice.address);
      const expectedReward = (60n * REWARD_PER_SECOND * ALLOC_POOL_0) / TOTAL_ALLOC;

      await masterChef.connect(alice).withdraw(0, stakeAmount);

      expect(await lp1.balanceOf(alice.address)).to.equal(lpBefore + stakeAmount);
      expect(await rewardToken.balanceOf(alice.address)).to.be.closeTo(
        expectedReward,
        ethers.parseEther("2")
      );
      expect((await masterChef.userInfo(0, alice.address)).amount).to.equal(0n);
    });

    it("harvest resets pendingReward to 0 and mints FARM to user", async function () {
      const { alice, masterChef, rewardToken } = await loadFixture(deployFarmFixture);

      await masterChef.connect(alice).deposit(0, ethers.parseEther("50"));
      await time.increase(90);

      const pendingBefore = await masterChef.pendingReward(0, alice.address);
      expect(pendingBefore).to.be.gt(0n);

      await masterChef.connect(alice).harvest(0);

      expect(await masterChef.pendingReward(0, alice.address)).to.equal(0n);
      expect(await rewardToken.balanceOf(alice.address)).to.be.gte(pendingBefore);
    });

    it("emergencyWithdraw returns LP, forfeits rewards, and zeroes user state", async function () {
      const { alice, masterChef, rewardToken, lp1 } = await loadFixture(deployFarmFixture);
      const stakeAmount = ethers.parseEther("100");

      await masterChef.connect(alice).deposit(0, stakeAmount);
      await time.increase(60);

      const lpBefore = await lp1.balanceOf(alice.address);
      await masterChef.connect(alice).emergencyWithdraw(0);

      expect(await lp1.balanceOf(alice.address)).to.equal(lpBefore + stakeAmount);
      expect(await rewardToken.balanceOf(alice.address)).to.equal(0n);

      const user = await masterChef.userInfo(0, alice.address);
      expect(user.amount).to.equal(0n);
      expect(user.rewardDebt).to.equal(0n);
      expect((await masterChef.poolInfo(0)).totalStaked).to.equal(0n);
    });
  });

  describe("Dynamic Parameters, Cap & Events", function () {
    it("applies updated allocPoint and rewardPerSecond from the moment of update", async function () {
      const { alice, masterChef } = await loadFixture(deployFarmFixture);

      await masterChef.connect(alice).deposit(0, ethers.parseEther("100"));
      await time.increase(60);

      // Phase 1: 60s at 1 FARM/s with 1000/1500 share = 40 FARM
      // Change pool 0 allocPoint to 500 (so 500/1000 = 50% share) and rate to 2 FARM/s
      await masterChef.set(0, 500, true);
      await masterChef.updateRewardPerSecond(ethers.parseEther("2"));

      const accruedAfterUpdate = await masterChef.pendingReward(0, alice.address);
      const expectedPhase1 = (60n * REWARD_PER_SECOND * ALLOC_POOL_0) / TOTAL_ALLOC;
      expect(accruedAfterUpdate).to.be.closeTo(expectedPhase1, ethers.parseEther("3"));

      // Phase 2: 60s at 2 FARM/s with 50% share = 60 FARM -> total ~100 FARM
      await time.increase(60);
      const totalPending = await masterChef.pendingReward(0, alice.address);
      expect(totalPending).to.be.closeTo(
        expectedPhase1 + ethers.parseEther("60"),
        ethers.parseEther("4")
      );
    });

    it("caps minted rewards without reverting when RewardToken supply cap is reached", async function () {
      const [owner, alice] = await ethers.getSigners();
      const smallCap = ethers.parseEther("50");

      const RewardToken = await ethers.getContractFactory("RewardToken");
      const rt = await RewardToken.deploy(smallCap);

      const MockLPToken = await ethers.getContractFactory("MockLPToken");
      const lp = await MockLPToken.deploy("Mock LP", "MLP");

      const MasterChef = await ethers.getContractFactory("MasterChef");
      const chef = await MasterChef.deploy(
        await rt.getAddress(),
        ethers.parseEther("10"),
        await time.latest()
      );
      await rt.transferOwnership(await chef.getAddress());
      await chef.add(1000, await lp.getAddress(), false);

      const stakeAmount = ethers.parseEther("100");
      await lp.mint(alice.address, stakeAmount);
      await lp.connect(alice).approve(await chef.getAddress(), stakeAmount);
      await chef.connect(alice).deposit(0, stakeAmount);

      // 20s * 10 FARM/s = 200 FARM pending, well above the 50 FARM cap
      await time.increase(20);

      await expect(chef.connect(alice).withdraw(0, stakeAmount)).to.not.be.reverted;
      expect(await rt.totalSupply()).to.equal(smallCap);
      expect(await rt.balanceOf(alice.address)).to.equal(smallCap);
      expect(await lp.balanceOf(alice.address)).to.equal(stakeAmount);

      // Subsequent harvest at cap also succeeds cleanly with 0 minted
      await expect(chef.connect(alice).harvest(0)).to.not.be.reverted;
    });

    it("emits PoolAdded, PoolUpdated, RewardPerSecondUpdated, Deposit, Harvest, Withdraw, EmergencyWithdraw", async function () {
      const { alice, masterChef, lp1 } = await loadFixture(deployFarmFixture);

      const MockLPToken = await ethers.getContractFactory("MockLPToken");
      const lp3 = await MockLPToken.deploy("LP3", "LP3");

      await expect(masterChef.add(250, await lp3.getAddress(), false))
        .to.emit(masterChef, "PoolAdded")
        .withArgs(2n, await lp3.getAddress(), 250n);

      await expect(masterChef.set(2, 300, false))
        .to.emit(masterChef, "PoolUpdated")
        .withArgs(2n, 300n);

      const newRate = ethers.parseEther("2");
      await expect(masterChef.updateRewardPerSecond(newRate))
        .to.emit(masterChef, "RewardPerSecondUpdated")
        .withArgs(REWARD_PER_SECOND, newRate);

      const stakeAmount = ethers.parseEther("100");
      await expect(masterChef.connect(alice).deposit(0, stakeAmount))
        .to.emit(masterChef, "Deposit")
        .withArgs(alice.address, 0n, stakeAmount);

      await time.increase(10);

      await expect(masterChef.connect(alice).harvest(0))
        .to.emit(masterChef, "Harvest");

      await expect(masterChef.connect(alice).withdraw(0, ethers.parseEther("40")))
        .to.emit(masterChef, "Withdraw")
        .withArgs(alice.address, 0n, ethers.parseEther("40"));

      await expect(masterChef.connect(alice).emergencyWithdraw(0))
        .to.emit(masterChef, "EmergencyWithdraw")
        .withArgs(alice.address, 0n, ethers.parseEther("60"));

      // Silence unused variable check
      expect(await lp1.symbol()).to.equal("LP1");
    });

    it("auto-harvests accrued rewards on a subsequent deposit and emits Harvest", async function () {
      const { alice, masterChef, rewardToken } = await loadFixture(deployFarmFixture);

      await masterChef.connect(alice).deposit(0, ethers.parseEther("100"));
      await time.increase(60);

      const pendingBefore = await masterChef.pendingReward(0, alice.address);
      expect(pendingBefore).to.be.gt(0n);

      await expect(masterChef.connect(alice).deposit(0, ethers.parseEther("50")))
        .to.emit(masterChef, "Harvest");

      const aliceFarm = await rewardToken.balanceOf(alice.address);
      expect(aliceFarm).to.be.gte(pendingBefore);
      expect((await masterChef.userInfo(0, alice.address)).amount).to.equal(
        ethers.parseEther("150")
      );
    });

    it("preserves reward fairness for remaining stakers after another user calls emergencyWithdraw", async function () {
      const { alice, bob, lp1, rewardToken } = await loadFixture(deployFarmFixture);

      const now = await time.latest();
      const futureStart = now + 100;

      const RewardToken = await ethers.getContractFactory("RewardToken");
      const rt = await RewardToken.deploy(CAP);
      const MasterChef = await ethers.getContractFactory("MasterChef");
      const chef = await MasterChef.deploy(
        await rt.getAddress(),
        REWARD_PER_SECOND,
        futureStart
      );
      await rt.transferOwnership(await chef.getAddress());
      await chef.add(1000, await lp1.getAddress(), false);

      const aliceStake = ethers.parseEther("100");
      const bobStake = ethers.parseEther("300");
      await lp1.connect(alice).approve(await chef.getAddress(), aliceStake);
      await lp1.connect(bob).approve(await chef.getAddress(), bobStake);

      await chef.connect(alice).deposit(0, aliceStake);
      await chef.connect(bob).deposit(0, bobStake);

      // Advance to exactly 100s after startTime; disable automine so emergencyWithdraw mines at exact timestamp
      await time.setNextBlockTimestamp(futureStart + 100);
      await chef.connect(alice).emergencyWithdraw(0);

      // Alice gets her LP back and forfeits all rewards
      expect(await rt.balanceOf(alice.address)).to.equal(0n);
      expect((await chef.userInfo(0, alice.address)).amount).to.equal(0n);

      // Bob should have earned 75 FARM (300/400 * 100) for the first 100s, NOT 100 FARM
      const bobPendingAt100 = await chef.pendingReward(0, bob.address);
      expect(bobPendingAt100).to.equal(ethers.parseEther("75"));

      // After another 100s alone, Bob earns ~100 more FARM -> total ~175 FARM (tiny 1e-10 rounding from 100e30 / 300e18)
      await time.increaseTo(futureStart + 200);
      expect(await chef.pendingReward(0, bob.address)).to.be.closeTo(
        ethers.parseEther("175"),
        ethers.parseUnits("1", 10)
      );
      expect(await rewardToken.totalSupply()).to.equal(0n);
    });

    it("validates zero addresses, invalid pids, withUpdate on add, and zero-amount edge cases", async function () {
      const { alice, masterChef } = await loadFixture(deployFarmFixture);

      const MasterChef = await ethers.getContractFactory("MasterChef");
      await expect(
        MasterChef.deploy(ethers.ZeroAddress, REWARD_PER_SECOND, await time.latest())
      ).to.be.revertedWith("MasterChef: zero reward token");

      await expect(
        masterChef.add(100, ethers.ZeroAddress, false)
      ).to.be.revertedWith("MasterChef: zero lp token");

      const badPid = 99n;
      await expect(masterChef.set(badPid, 100, false)).to.be.revertedWith("MasterChef: invalid pid");
      await expect(masterChef.updatePool(badPid)).to.be.revertedWith("MasterChef: invalid pid");
      await expect(masterChef.pendingReward(badPid, alice.address)).to.be.revertedWith("MasterChef: invalid pid");
      await expect(masterChef.connect(alice).deposit(badPid, 1n)).to.be.revertedWith("MasterChef: invalid pid");
      await expect(masterChef.connect(alice).withdraw(badPid, 1n)).to.be.revertedWith("MasterChef: invalid pid");
      await expect(masterChef.connect(alice).harvest(badPid)).to.be.revertedWith("MasterChef: invalid pid");
      await expect(masterChef.connect(alice).emergencyWithdraw(badPid)).to.be.revertedWith("MasterChef: invalid pid");

      // add with _withUpdate = true updates existing pools cleanly
      const MockLPToken = await ethers.getContractFactory("MockLPToken");
      const lp3 = await MockLPToken.deploy("LP3", "LP3");
      await expect(masterChef.add(200, await lp3.getAddress(), true))
        .to.emit(masterChef, "PoolAdded")
        .withArgs(2n, await lp3.getAddress(), 200n);

      // Zero-amount deposit, withdraw, harvest, and emergencyWithdraw succeed cleanly
      await expect(masterChef.connect(alice).deposit(0, 0n)).to.not.be.reverted;
      await expect(masterChef.connect(alice).withdraw(0, 0n)).to.not.be.reverted;
      await expect(masterChef.connect(alice).harvest(0)).to.not.be.reverted;
      await expect(masterChef.connect(alice).emergencyWithdraw(0)).to.not.be.reverted;
    });
  });
});
