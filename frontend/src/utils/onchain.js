import { ethers } from "ethers";

const contractModules = import.meta.glob("../contracts.json", { eager: true });
const rawContracts = contractModules["../contracts.json"];
export const contracts = rawContracts ? rawContracts.default ?? rawContracts : null;

export const isDeployed = Boolean(contracts && contracts.masterChef?.address);
export const targetChainId = Number(contracts?.chainId || 31337);
export const allowLocalWallet = import.meta.env.DEV && targetChainId === 31337;

const MAX_CACHED_EVENTS = 120;
const eventCache = {
  key: "",
  lastBlock: -1,
  byId: new Map(),
};

export function resetEventCache() {
  eventCache.key = "";
  eventCache.lastBlock = -1;
  eventCache.byId.clear();
}

function getCacheKey(chef) {
  return `${String(chef.target || contracts?.masterChef?.address || "").toLowerCase()}-${targetChainId}`;
}

export async function queryMasterChefEvents(chef, latestBlockHint, forceRefresh = false) {
  const key = getCacheKey(chef);
  const latestBlock =
    typeof latestBlockHint === "number"
      ? latestBlockHint
      : await chef.runner.provider.getBlockNumber();

  // Reset cache on contract change, explicit refresh, or chain reset (e.g. Hardhat restarted)
  if (
    forceRefresh ||
    eventCache.key !== key ||
    latestBlock < eventCache.lastBlock
  ) {
    eventCache.key = key;
    eventCache.lastBlock = -1;
    eventCache.byId.clear();
  }

  const fromBlock = eventCache.lastBlock >= 0 ? eventCache.lastBlock + 1 : 0;
  if (fromBlock <= latestBlock) {
    const [
      deposits,
      withdraws,
      harvests,
      emergencies,
      poolAdded,
      poolUpdated,
      rateUpdated,
    ] = await Promise.all([
      chef.queryFilter(chef.filters.Deposit(), fromBlock, latestBlock),
      chef.queryFilter(chef.filters.Withdraw(), fromBlock, latestBlock),
      chef.queryFilter(chef.filters.Harvest(), fromBlock, latestBlock),
      chef.queryFilter(chef.filters.EmergencyWithdraw(), fromBlock, latestBlock),
      chef.queryFilter(chef.filters.PoolAdded(), fromBlock, latestBlock),
      chef.queryFilter(chef.filters.PoolUpdated(), fromBlock, latestBlock),
      chef.queryFilter(chef.filters.RewardPerSecondUpdated(), fromBlock, latestBlock),
    ]);

    const ingest = (list, type, mapArgs) => {
      for (const ev of list) {
        const id = `${ev.transactionHash}-${ev.index}`;
        eventCache.byId.set(id, {
          id,
          type,
          blockNumber: ev.blockNumber,
          txIndex: ev.transactionIndex ?? 0,
          logIndex: ev.index ?? 0,
          txHash: ev.transactionHash,
          ...mapArgs(ev.args),
        });
      }
    };

    ingest(deposits, "Deposit", (a) => ({
      user: a.user,
      pid: Number(a.pid),
      amount: a.amount,
    }));
    ingest(withdraws, "Withdraw", (a) => ({
      user: a.user,
      pid: Number(a.pid),
      amount: a.amount,
    }));
    ingest(harvests, "Harvest", (a) => ({
      user: a.user,
      pid: Number(a.pid),
      amount: a.amount,
    }));
    ingest(emergencies, "EmergencyWithdraw", (a) => ({
      user: a.user,
      pid: Number(a.pid),
      amount: a.amount,
    }));
    ingest(poolAdded, "PoolAdded", (a) => ({
      pid: Number(a.pid),
      allocPoint: a.allocPoint.toString(),
    }));
    ingest(poolUpdated, "PoolUpdated", (a) => ({
      pid: Number(a.pid),
      allocPoint: a.allocPoint.toString(),
    }));
    ingest(rateUpdated, "RewardPerSecondUpdated", (a) => ({
      oldRate: a.oldRate,
      newRate: a.newRate,
    }));

    eventCache.lastBlock = latestBlock;
  }

  const merged = Array.from(eventCache.byId.values());
  merged.sort((a, b) => {
    if (b.blockNumber !== a.blockNumber) return b.blockNumber - a.blockNumber;
    if (b.txIndex !== a.txIndex) return b.txIndex - a.txIndex;
    return b.logIndex - a.logIndex;
  });

  return merged.slice(0, MAX_CACHED_EVENTS);
}

export async function fetchProtocolSnapshot(provider, targetUser = "") {
  const [network, blockNumber] = await Promise.all([
    provider.getNetwork(),
    provider.getBlockNumber(),
  ]);

  if (Number(network.chainId) !== targetChainId) {
    const err = new Error(
      `Sai mạng (chainId ${network.chainId}). Vui lòng chuyển sang Hardhat (${targetChainId}).`
    );
    err.code = "WRONG_NETWORK";
    throw err;
  }

  const chef = new ethers.Contract(
    contracts.masterChef.address,
    contracts.masterChef.abi,
    provider
  );
  const rewardToken = new ethers.Contract(
    contracts.rewardToken.address,
    contracts.rewardToken.abi,
    provider
  );

  const [
    rewardPerSecond,
    rewardSupply,
    rewardCap,
    totalAllocPoint,
    length,
    masterChefOwner,
    rewardTokenOwner,
    farmBalance,
  ] = await Promise.all([
    chef.rewardPerSecond(),
    rewardToken.totalSupply(),
    rewardToken.cap(),
    chef.totalAllocPoint(),
    chef.poolLength(),
    chef.owner(),
    rewardToken.owner(),
    targetUser ? rewardToken.balanceOf(targetUser) : Promise.resolve(0n),
  ]);

  const poolCount = Number(length);
  const pools = [];
  for (let pid = 0; pid < poolCount; pid++) {
    const [info, user, pending] = await Promise.all([
      chef.poolInfo(pid),
      targetUser
        ? chef.userInfo(pid, targetUser)
        : Promise.resolve({ amount: 0n, rewardDebt: 0n }),
      targetUser ? chef.pendingReward(pid, targetUser) : Promise.resolve(0n),
    ]);

    const lpContract = new ethers.Contract(info.lpToken, contracts.lpAbi, provider);
    const knownLp = contracts.lpTokens?.find(
      (t) => t.address.toLowerCase() === info.lpToken.toLowerCase()
    );
    const [symbol, lpBalance, allowance] = await Promise.all([
      knownLp ? Promise.resolve(knownLp.symbol) : lpContract.symbol(),
      targetUser ? lpContract.balanceOf(targetUser) : Promise.resolve(0n),
      targetUser
        ? lpContract.allowance(targetUser, contracts.masterChef.address)
        : Promise.resolve(0n),
    ]);

    pools.push({
      pid,
      lpAddress: info.lpToken,
      symbol,
      allocPoint: info.allocPoint,
      lastRewardTime: info.lastRewardTime,
      accRewardPerShare: info.accRewardPerShare,
      totalStaked: info.totalStaked,
      userStaked: user.amount,
      rewardDebt: user.rewardDebt,
      pending,
      lpBalance,
      allowance,
    });
  }

  return {
    chef,
    blockNumber,
    rewardPerSecond,
    rewardSupply,
    rewardCap,
    totalAllocPoint,
    masterChefOwner,
    rewardTokenOwner,
    farmBalance,
    pools,
  };
}

export async function ensureMetamaskNetwork(rpcUrl) {
  const provider = new ethers.BrowserProvider(window.ethereum);
  const network = await provider.getNetwork();
  if (Number(network.chainId) === targetChainId) {
    return provider;
  }

  const hexChainId = "0x" + targetChainId.toString(16);
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: hexChainId }],
    });
  } catch (switchErr) {
    if (switchErr.code === 4902) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: hexChainId,
            chainName: "Hardhat Localhost",
            nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
            rpcUrls: [rpcUrl],
          },
        ],
      });
    } else {
      throw switchErr;
    }
  }
  return new ethers.BrowserProvider(window.ethereum);
}
