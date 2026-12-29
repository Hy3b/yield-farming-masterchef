import { ethers } from "ethers";

export const LOCAL_RPC_URL = "http://127.0.0.1:8545";

export const DEMO_ACCOUNTS = [
  {
    index: 0,
    label: "Admin #0",
    role: "Owner",
    address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  },
  {
    index: 1,
    label: "Alice #1",
    role: "User",
    address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  },
  {
    index: 2,
    label: "Bob #2",
    role: "User",
    address: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
  },
];

export const PAIR_DESCRIPTIONS = {
  LP1: "FARM-ETH LP",
  LP2: "FARM-USDT LP",
};

export function formatToken(value, maxDecimals = 4) {
  if (value === undefined || value === null) return "0";
  try {
    const str = ethers.formatUnits(value, 18);
    const [whole, frac = ""] = str.split(".");
    const formattedWhole = Number(whole).toLocaleString("en-US");
    const trimmed = frac.slice(0, maxDecimals).replace(/0+$/, "");
    return trimmed ? `${formattedWhole}.${trimmed}` : formattedWhole;
  } catch {
    return "0";
  }
}

export function formatCompactSupply(value) {
  if (value === undefined || value === null) return "0";
  const num = Number(ethers.formatUnits(value, 18));
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(2).replace(/\.?0+$/, "")}K`;
  return num.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function parseInput(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return 0n;
  try {
    const parsed = ethers.parseUnits(trimmed, 18);
    return parsed > 0n ? parsed : 0n;
  } catch {
    return null;
  }
}

export function shortAddress(addr) {
  if (!addr) return "";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function getAccountLabel(addr) {
  if (!addr) return "";
  const hit = DEMO_ACCOUNTS.find(
    (a) => a.address.toLowerCase() === addr.toLowerCase()
  );
  return hit ? hit.label : shortAddress(addr);
}

export function calcPct(part, total) {
  if (!total || total === 0n || !part) return 0;
  return Number((part * 10000n) / total) / 100;
}

export function formatTimestamp(ts) {
  if (!ts) return "—";
  const d = new Date(Number(ts) * 1000);
  return d.toLocaleTimeString("vi-VN", { hour12: false });
}
