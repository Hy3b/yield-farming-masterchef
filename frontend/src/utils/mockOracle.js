import { ethers } from "ethers";
import { calcPct } from "./format";

export const SECONDS_PER_YEAR = 365 * 24 * 60 * 60;

// Demo Oracle prices (Simulated USD) for local network #31337.
// Real production MasterChef frontends source these from Chainlink/TWAP/DEX reserves.
export const DEMO_PRICES_USD = {
  FARM: 0.1,
  LP1: 250.0, // FARM-ETH LP (simulated)
  LP2: 100.0, // FARM-USDT LP (simulated)
};

export function getTokenPriceUsd(symbol) {
  if (!symbol) return 1.0;
  return DEMO_PRICES_USD[symbol] ?? 1.0;
}

export function formatUsd(amount, { compact = false } = {}) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num) || num <= 0) return "$0.00";
  if (compact) {
    if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`;
    if (num >= 10_000) return `$${(num / 1_000).toFixed(1)}K`;
    if (num >= 1_000) return `$${(num / 1_000).toFixed(2)}K`;
  }
  if (num < 0.01) return "<$0.01";
  return `$${num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPercent(val, maxDecimals = 2) {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  if (val > 99999) return ">99,999%";
  if (val >= 1000) return `${Math.round(val).toLocaleString("en-US")}%`;
  return `${val.toFixed(maxDecimals)}%`;
}

export function bigIntToFloat(value, decimals = 18) {
  if (!value) return 0;
  try {
    return Number(ethers.formatUnits(value, decimals));
  } catch {
    return 0;
  }
}

export function calcPoolMetrics(pool, rewardPerSecond, totalAllocPoint) {
  const farmPrice = getTokenPriceUsd("FARM");
  const lpPrice = getTokenPriceUsd(pool.symbol);

  const allocPct = calcPct(pool.allocPoint, totalAllocPoint);
  const multiplier = Number(pool.allocPoint || 0n) / 100;

  const poolRatePerSec =
    totalAllocPoint > 0n
      ? (rewardPerSecond * pool.allocPoint) / totalAllocPoint
      : 0n;
  const poolRatePerSecFloat = bigIntToFloat(poolRatePerSec);
  const poolRatePerYear = poolRatePerSecFloat * SECONDS_PER_YEAR;
  const poolRewardUsdPerYear = poolRatePerYear * farmPrice;

  const totalStakedFloat = bigIntToFloat(pool.totalStaked);
  const userStakedFloat = bigIntToFloat(pool.userStaked);
  const lpBalanceFloat = bigIntToFloat(pool.lpBalance);
  const pendingFloat = bigIntToFloat(pool.pending);

  const tvlUsd = totalStakedFloat * lpPrice;
  const userStakedUsd = userStakedFloat * lpPrice;
  const lpBalanceUsd = lpBalanceFloat * lpPrice;
  const pendingUsd = pendingFloat * farmPrice;

  // Annualized simple percentage yield (APR)
  const apr = tvlUsd > 0 ? (poolRewardUsdPerYear / tvlUsd) * 100 : null;

  // Estimated daily-compounded APY (capped for safe math)
  let apy = null;
  if (apr !== null) {
    const dailyRate = apr / 100 / 365;
    apy = dailyRate < 0.5 ? (Math.pow(1 + dailyRate, 365) - 1) * 100 : null;
  }

  return {
    farmPrice,
    lpPrice,
    allocPct,
    multiplier,
    poolRatePerSec,
    poolRatePerYear,
    tvlUsd,
    userStakedUsd,
    lpBalanceUsd,
    pendingUsd,
    apr,
    apy,
  };
}

export function calcRoi({ principalUsd, apr, days, compoundDaily }) {
  const principal = Number(principalUsd || 0);
  const farmPrice = getTokenPriceUsd("FARM");
  if (!principal || !apr || !Number.isFinite(apr) || apr <= 0) {
    return { usdEarned: 0, farmEarned: 0, roiPct: 0 };
  }

  const dailyRate = apr / 100 / 365;
  let roiFactor;
  if (compoundDaily) {
    const safeDaily = Math.min(dailyRate, 1);
    roiFactor = Math.pow(1 + safeDaily, days) - 1;
  } else {
    roiFactor = dailyRate * days;
  }

  const usdEarned = principal * roiFactor;
  const farmEarned = farmPrice > 0 ? usdEarned / farmPrice : 0;
  return {
    usdEarned,
    farmEarned,
    roiPct: roiFactor * 100,
  };
}
