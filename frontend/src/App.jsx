import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ethers } from "ethers";
import OverviewStrip from "./components/OverviewStrip";
import PoolCard from "./components/PoolCard";
import PoolTable from "./components/PoolTable";
import ActivityFeed from "./components/ActivityFeed";
import RoiCalculatorModal from "./components/RoiCalculatorModal";
import { MasterChefLogo } from "./components/TokenIcons";
import {
  DEMO_ACCOUNTS,
  LOCAL_RPC_URL,
  PAIR_DESCRIPTIONS,
  formatToken,
  getAccountLabel,
  shortAddress,
} from "./utils/format";
import { DEMO_PRICES_USD, calcPoolMetrics, formatUsd } from "./utils/mockOracle";
import {
  allowLocalWallet,
  contracts,
  ensureMetamaskNetwork,
  fetchProtocolSnapshot,
  isDeployed,
  queryMasterChefEvents,
  targetChainId,
} from "./utils/onchain";

const USER_ACCOUNTS = DEMO_ACCOUNTS.filter((a) => a.role === "User");

export default function App() {
  const [account, setAccount] = useState("");
  const [walletMode, setWalletMode] = useState(""); // "" | "local" | "metamask"
  const [activeTab, setActiveTab] = useState("farming");
  const [presentationMode, setPresentationMode] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // PancakeSwap-style farm controls
  const [farmFilter, setFarmFilter] = useState("all"); // "all" | "staked"
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("pid"); // "pid" | "apr" | "tvl" | "alloc"
  const [viewMode, setViewMode] = useState("card"); // "card" | "table"
  const [roiTarget, setRoiTarget] = useState(null); // { pool, metrics }

  const [blockNumber, setBlockNumber] = useState(0);
  const [chainOnline, setChainOnline] = useState(false);
  const [farmBalance, setFarmBalance] = useState(0n);
  const [rewardPerSecond, setRewardPerSecond] = useState(0n);
  const [rewardSupply, setRewardSupply] = useState(0n);
  const [rewardCap, setRewardCap] = useState(0n);
  const [totalAllocPoint, setTotalAllocPoint] = useState(0n);
  const [pools, setPools] = useState([]);
  const [events, setEvents] = useState([]);

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", kind: "info" });
  const [error, setError] = useState("");

  useEffect(() => {
    const onDocClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const getReadProvider = useCallback(
    (modeOverride) => {
      const mode = modeOverride ?? walletMode;
      if (mode === "metamask" && window.ethereum) {
        return new ethers.BrowserProvider(window.ethereum);
      }
      if (allowLocalWallet) {
        return new ethers.JsonRpcProvider(LOCAL_RPC_URL);
      }
      if (window.ethereum) {
        return new ethers.BrowserProvider(window.ethereum);
      }
      return null;
    },
    [walletMode]
  );

  const loadFarmData = useCallback(
    async (
      userOverride,
      modeOverride,
      { includeEvents = false, forceEvents = false } = {}
    ) => {
      if (!isDeployed) return;
      const targetUser = userOverride !== undefined ? userOverride : account;
      const provider = getReadProvider(modeOverride);
      if (!provider) return;

      try {
        const snap = await fetchProtocolSnapshot(provider, targetUser);
        setChainOnline(true);
        setBlockNumber(snap.blockNumber);
        setRewardPerSecond(snap.rewardPerSecond);
        setRewardSupply(snap.rewardSupply);
        setRewardCap(snap.rewardCap);
        setTotalAllocPoint(snap.totalAllocPoint);
        setFarmBalance(snap.farmBalance);
        setPools(snap.pools);

        if (includeEvents) {
          try {
            const list = await queryMasterChefEvents(
              snap.chef,
              snap.blockNumber,
              forceEvents
            );
            setEvents(list);
          } catch {
            // ignore transient event errors
          }
        }
      } catch (err) {
        setChainOnline(false);
        if (targetUser || err.code === "WRONG_NETWORK") {
          setError(
            err.shortMessage || err.message || "Không tải được dữ liệu hợp đồng."
          );
        }
      }
    },
    [account, getReadProvider]
  );

  useEffect(() => {
    if (!isDeployed) return;
    loadFarmData(account, walletMode, { includeEvents: true });
    const timer = setInterval(() => {
      loadFarmData(account, walletMode, {
        includeEvents: activeTab === "activity",
      });
    }, 3000);
    return () => clearInterval(timer);
  }, [account, activeTab, loadFarmData, walletMode]);

  const connectMetaMask = async () => {
    setError("");
    setStatus({ text: "", kind: "info" });
    if (!window.ethereum) {
      setError(
        "Chưa phát hiện ví MetaMask. Bạn có thể cài MetaMask hoặc dùng nhanh Ví Demo (Alice #1 / Bob #2)."
      );
      return;
    }
    try {
      setBusy(true);
      await ensureMetamaskNetwork(LOCAL_RPC_URL);
      const accounts = await window.ethereum.request({
        method: "eth_requestAccounts",
      });
      if (accounts.length > 0) {
        setWalletMode("metamask");
        setAccount(accounts[0]);
        await loadFarmData(accounts[0], "metamask", { includeEvents: true });
        setStatus({
          text: `Đã kết nối MetaMask (${shortAddress(accounts[0])}).`,
          kind: "success",
        });
      }
    } catch (err) {
      setError(err.shortMessage || err.message || "Kết nối MetaMask thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const connectDemoUser = async (index = 1) => {
    setError("");
    setStatus({ text: "", kind: "info" });
    try {
      setBusy(true);
      const provider = new ethers.JsonRpcProvider(LOCAL_RPC_URL);
      const network = await provider.getNetwork();
      if (Number(network.chainId) !== targetChainId) {
        setError(
          `Node local đang ở chainId ${network.chainId}, cần ${targetChainId}.`
        );
        return;
      }
      const signer = await provider.getSigner(index);
      const addr = await signer.getAddress();
      setWalletMode("local");
      setAccount(addr);
      await loadFarmData(addr, "local", { includeEvents: true });
      setStatus({
        text: `Đang dùng ví ${getAccountLabel(addr)} (${shortAddress(addr)}).`,
        kind: "success",
      });
    } catch (err) {
      setError(
        err.shortMessage ||
          err.message ||
          "Không kết nối được Hardhat node tại http://127.0.0.1:8545."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConnectPrompt = () => {
    if (allowLocalWallet) {
      connectDemoUser(1);
    } else {
      connectMetaMask();
    }
  };

  const disconnectWallet = () => {
    setAccount("");
    setWalletMode("");
    setFarmBalance(0n);
    setStatus({ text: "", kind: "info" });
    setError("");
  };

  useEffect(() => {
    if (!window.ethereum || !isDeployed || walletMode !== "metamask") return;
    const handleAccountsChanged = (accounts) => {
      if (accounts.length === 0) {
        disconnectWallet();
      } else {
        setAccount(accounts[0]);
        loadFarmData(accounts[0], "metamask", { includeEvents: true });
      }
    };
    const handleChainChanged = () => {
      if (account) {
        loadFarmData(account, "metamask", { includeEvents: true });
      }
    };
    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);
    return () => {
      window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
      window.ethereum.removeListener("chainChanged", handleChainChanged);
    };
  }, [account, loadFarmData, walletMode]);

  const getSignerContracts = async () => {
    const provider =
      walletMode === "local"
        ? new ethers.JsonRpcProvider(LOCAL_RPC_URL)
        : await ensureMetamaskNetwork(LOCAL_RPC_URL);
    const signer =
      walletMode === "local"
        ? await provider.getSigner(account)
        : await provider.getSigner();
    const chef = new ethers.Contract(
      contracts.masterChef.address,
      contracts.masterChef.abi,
      signer
    );
    return { signer, chef };
  };

  const handleAction = async (type, pool, amount, onSuccess) => {
    if (!account) return;
    setError("");
    setBusy(true);

    try {
      const { signer, chef } = await getSignerContracts();
      const lp = new ethers.Contract(pool.lpAddress, contracts.lpAbi, signer);

      let tx;
      let doneText = "Giao dịch thành công!";
      if (type === "faucet") {
        setStatus({ text: `Đang mint +100 ${pool.symbol} vào ví...`, kind: "info" });
        tx = await lp.mint(account, ethers.parseUnits("100", 18));
        doneText = `Đã nhận thêm 100 ${pool.symbol}.`;
      } else if (type === "approve") {
        setStatus({
          text: `Đang cấp quyền (Approve) ${formatToken(amount, 2)} ${pool.symbol}...`,
          kind: "info",
        });
        tx = await lp.approve(contracts.masterChef.address, amount);
        doneText = `Đã Approve ${pool.symbol}. Giờ bạn có thể Deposit!`;
      } else if (type === "deposit") {
        setStatus({
          text: `Đang stake ${formatToken(amount, 2)} ${pool.symbol} vào Pool #${pool.pid}...`,
          kind: "info",
        });
        tx = await chef.deposit(pool.pid, amount);
        doneText = `Đã Deposit ${formatToken(amount, 2)} ${pool.symbol} vào Pool #${pool.pid}.`;
      } else if (type === "withdraw") {
        setStatus({
          text: `Đang rút ${formatToken(amount, 2)} ${pool.symbol} từ Pool #${pool.pid}...`,
          kind: "info",
        });
        tx = await chef.withdraw(pool.pid, amount);
        doneText = `Đã rút ${formatToken(amount, 2)} ${pool.symbol} (kèm tự động harvest FARM).`;
      } else if (type === "harvest") {
        setStatus({
          text: `Đang thu hoạch FARM từ Pool #${pool.pid}...`,
          kind: "info",
        });
        tx = await chef.harvest(pool.pid);
        doneText = `Đã Harvest FARM về ví từ Pool #${pool.pid}.`;
      } else if (type === "emergency") {
        setStatus({
          text: `Đang rút khẩn cấp toàn bộ LP từ Pool #${pool.pid}...`,
          kind: "info",
        });
        tx = await chef.emergencyWithdraw(pool.pid);
        doneText = `Đã Emergency Withdraw từ Pool #${pool.pid} (bỏ qua phần thưởng chờ).`;
      }

      await tx.wait();
      setStatus({ text: doneText, kind: "success" });
      if (onSuccess) onSuccess();
      await loadFarmData(account, walletMode, { includeEvents: true });
    } catch (err) {
      setStatus({ text: "", kind: "info" });
      setError(err.shortMessage || err.message || "Giao dịch thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const handleHarvestAll = async () => {
    const claimable = pools.filter((p) => p.pending > 0n);
    if (!account || claimable.length === 0) return;

    setError("");
    setBusy(true);
    try {
      const { chef } = await getSignerContracts();
      for (let i = 0; i < claimable.length; i++) {
        const p = claimable[i];
        setStatus({
          text: `Đang Harvest (${i + 1}/${claimable.length}): Pool #${p.pid} (${p.symbol})...`,
          kind: "info",
        });
        const tx = await chef.harvest(p.pid);
        await tx.wait();
      }
      setStatus({
        text: `Đã thu hoạch toàn bộ FARM từ ${claimable.length} pool về ví!`,
        kind: "success",
      });
      await loadFarmData(account, walletMode, { includeEvents: true });
    } catch (err) {
      setStatus({ text: "", kind: "info" });
      setError(err.shortMessage || err.message || "Thu hoạch hàng loạt thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const poolItems = useMemo(
    () =>
      pools.map((pool) => ({
        pool,
        metrics: calcPoolMetrics(pool, rewardPerSecond, totalAllocPoint),
      })),
    [pools, rewardPerSecond, totalAllocPoint]
  );

  const filteredPoolItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = poolItems.filter(({ pool }) => {
      if (farmFilter === "staked" && pool.userStaked === 0n) return false;
      if (!q) return true;
      const pair = (PAIR_DESCRIPTIONS[pool.symbol] || "").toLowerCase();
      return (
        pool.symbol.toLowerCase().includes(q) ||
        pair.includes(q) ||
        `#${pool.pid}`.includes(q)
      );
    });

    list.sort((a, b) => {
      if (sortBy === "apr") {
        return (b.metrics.apr ?? -1) - (a.metrics.apr ?? -1);
      }
      if (sortBy === "tvl") {
        return b.metrics.tvlUsd - a.metrics.tvlUsd;
      }
      if (sortBy === "alloc") {
        return Number(b.pool.allocPoint - a.pool.allocPoint);
      }
      return a.pool.pid - b.pool.pid;
    });

    return list;
  }, [poolItems, farmFilter, searchQuery, sortBy]);

  return (
    <div className={`app-shell ${presentationMode ? "presentation-mode" : ""}`}>
      <header className="topbar">
        <div className="brand-group">
          <MasterChefLogo variant="user" />
          <div>
            <div className="brand-title-row">
              <h1>MasterChef Farms</h1>
              <span className={`live-chip ${chainOnline ? "" : "offline"}`}>
                <span className="pulse-dot" />
                {chainOnline ? `LIVE · #${blockNumber}` : "OFFLINE"}
              </span>
            </div>
            <p className="brand-subtitle">
              Yield Farming · Chain #{targetChainId}
            </p>
          </div>
        </div>

        <nav className="topbar-nav" aria-label="Điều hướng chính">
          <button
            type="button"
            className={`nav-pill ${activeTab === "farming" ? "active" : ""}`}
            onClick={() => setActiveTab("farming")}
          >
            <span>Farms</span>
            {pools.length > 0 && <span className="tab-count">{pools.length}</span>}
          </button>
          <button
            type="button"
            className={`nav-pill ${activeTab === "activity" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("activity");
              loadFarmData(account, walletMode, { includeEvents: true });
            }}
          >
            <span>Nhật ký</span>
            {events.length > 0 && <span className="tab-count">{events.length}</span>}
          </button>
        </nav>

        <div className="topbar-controls">
          {allowLocalWallet && walletMode === "local" && (
            <div className="account-switcher" role="group" aria-label="Chuyển ví demo">
              {USER_ACCOUNTS.map((demo) => {
                const active =
                  account.toLowerCase() === demo.address.toLowerCase();
                return (
                  <button
                    key={demo.index}
                    type="button"
                    className={`switcher-btn ${active ? "active" : ""}`}
                    disabled={busy}
                    onClick={() => connectDemoUser(demo.index)}
                    title={`${demo.label} — ${demo.address}`}
                  >
                    {demo.label}
                  </button>
                );
              })}
            </div>
          )}

          {!account ? (
            <>
              {allowLocalWallet && (
                <button
                  type="button"
                  className="btn btn-amber btn-sm"
                  disabled={busy || !isDeployed}
                  onClick={() => connectDemoUser(1)}
                >
                  Demo (Alice)
                </button>
              )}
              <button
                type="button"
                className="btn btn-surface btn-sm"
                disabled={busy || !isDeployed}
                onClick={connectMetaMask}
              >
                Kết nối Ví
              </button>
            </>
          ) : (
            <>
              <div className="wallet-badge">
                <span className="wallet-role user">
                  {getAccountLabel(account) === shortAddress(account)
                    ? "User"
                    : getAccountLabel(account)}
                </span>
                <span className="mono">{shortAddress(account)}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={disconnectWallet}
              >
                Thoát
              </button>
            </>
          )}

          <div className="utility-wrap" ref={menuRef}>
            <button
              type="button"
              className={`btn btn-ghost btn-sm ${menuOpen ? "active" : ""}`}
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label="Mở tiện ích thêm"
            >
              ⋯
            </button>
            {menuOpen && (
              <div className="utility-popover">
                <button
                  type="button"
                  className="utility-item"
                  onClick={() => {
                    setPresentationMode((v) => !v);
                    setMenuOpen(false);
                  }}
                >
                  <span>Chế độ trình chiếu</span>
                  <span>{presentationMode ? "Bật" : "Tắt"}</span>
                </button>
                <a className="utility-item" href="/admin.html">
                  <span>Cổng Owner Console</span>
                  <span>↗</span>
                </a>
                <div className="utility-meta">
                  <strong>Demo Oracle (Simulated USD)</strong>
                  <br />
                  FARM: {formatUsd(DEMO_PRICES_USD.FARM)} · LP1:{" "}
                  {formatUsd(DEMO_PRICES_USD.LP1)} · LP2:{" "}
                  {formatUsd(DEMO_PRICES_USD.LP2)}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {!isDeployed && (
        <div className="toast-stack">
          <div className="banner banner-error">
            <span>
              Chưa deploy hợp đồng — hãy chạy <code>npm run deploy:local</code>{" "}
              (khi Hardhat node đang chạy) để tạo{" "}
              <code>frontend/src/contracts.json</code>.
            </span>
          </div>
        </div>
      )}

      {(status.text || error) && (
        <div className="toast-stack">
          {status.text && (
            <div
              className={`banner ${
                status.kind === "success" ? "banner-success" : "banner-info"
              }`}
            >
              <span>{status.text}</span>
              <button
                type="button"
                className="banner-dismiss"
                onClick={() => setStatus({ text: "", kind: "info" })}
                aria-label="Đóng thông báo"
              >
                ×
              </button>
            </div>
          )}
          {error && (
            <div className="banner banner-error">
              <span>{error}</span>
              <button
                type="button"
                className="banner-dismiss"
                onClick={() => setError("")}
                aria-label="Đóng lỗi"
              >
                ×
              </button>
            </div>
          )}
        </div>
      )}

      {isDeployed && activeTab === "farming" && (
        <>
          <OverviewStrip
            rewardPerSecond={rewardPerSecond}
            rewardSupply={rewardSupply}
            rewardCap={rewardCap}
            totalAllocPoint={totalAllocPoint}
            farmBalance={farmBalance}
            poolItems={poolItems}
            account={account}
            busy={busy}
            onHarvestAll={handleHarvestAll}
          />

          <div className="farms-toolbar" role="region" aria-label="Bộ lọc và sắp xếp pool">
            <div className="toolbar-left">
              <div className="segmented" role="group" aria-label="Lọc trạng thái">
                <button
                  type="button"
                  className={`seg-btn ${farmFilter === "all" ? "active" : ""}`}
                  onClick={() => setFarmFilter("all")}
                >
                  Tất cả ({poolItems.length})
                </button>
                <button
                  type="button"
                  className={`seg-btn ${farmFilter === "staked" ? "active" : ""}`}
                  onClick={() => setFarmFilter("staked")}
                >
                  Đang stake (
                  {poolItems.filter((i) => i.pool.userStaked > 0n).length})
                </button>
              </div>

              <input
                type="search"
                className="search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm cặp LP (vd: ETH, USDT)..."
                aria-label="Tìm pool"
              />
            </div>

            <div className="toolbar-right">
              <select
                className="sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sắp xếp pool"
              >
                <option value="pid">Sắp xếp: Mặc định (PID)</option>
                <option value="apr">APR cao nhất</option>
                <option value="tvl">TVL cao nhất</option>
                <option value="alloc">AllocPoint cao nhất</option>
              </select>

              <div className="segmented" role="group" aria-label="Chế độ hiển thị">
                <button
                  type="button"
                  className={`seg-btn ${viewMode === "card" ? "active" : ""}`}
                  onClick={() => setViewMode("card")}
                >
                  Cards
                </button>
                <button
                  type="button"
                  className={`seg-btn ${viewMode === "table" ? "active" : ""}`}
                  onClick={() => setViewMode("table")}
                >
                  Table
                </button>
              </div>
            </div>
          </div>

          {filteredPoolItems.length === 0 ? (
            <div className="empty-feed">
              {pools.length === 0
                ? chainOnline
                  ? "Chưa có pool nào trong MasterChef. Hãy mở Cổng Owner (/admin.html) để thêm pool."
                  : "Đang chờ kết nối Hardhat node (http://127.0.0.1:8545)..."
                : "Không tìm thấy pool phù hợp với bộ lọc hiện tại."}
            </div>
          ) : viewMode === "card" ? (
            <main className="pools-grid">
              {filteredPoolItems.map(({ pool, metrics }) => (
                <PoolCard
                  key={pool.pid}
                  pool={pool}
                  metrics={metrics}
                  connected={Boolean(account)}
                  busy={busy}
                  onAction={handleAction}
                  onOpenRoi={(p, m) => setRoiTarget({ pool: p, metrics: m })}
                  onConnectPrompt={handleConnectPrompt}
                />
              ))}
            </main>
          ) : (
            <PoolTable
              items={filteredPoolItems}
              connected={Boolean(account)}
              busy={busy}
              onAction={handleAction}
              onOpenRoi={(p, m) => setRoiTarget({ pool: p, metrics: m })}
              onConnectPrompt={handleConnectPrompt}
            />
          )}
        </>
      )}

      {isDeployed && activeTab === "activity" && (
        <ActivityFeed
          events={events}
          pools={pools}
          currentAccount={account}
          busy={busy}
          onRefresh={() =>
            loadFarmData(account, walletMode, {
              includeEvents: true,
              forceEvents: true,
            })
          }
        />
      )}

      {roiTarget && (
        <RoiCalculatorModal
          pool={roiTarget.pool}
          metrics={roiTarget.metrics}
          onClose={() => setRoiTarget(null)}
        />
      )}

      <footer className="app-footer">
        <span>
          MasterChef Farms · Bảo mật bởi <code>ReentrancyGuard</code>,{" "}
          <code>SafeERC20</code> &amp; <code>ERC20Capped</code> · Giá USD là{" "}
          <strong>Simulated USD</strong>
        </span>
        <a href="/admin.html">Cổng Quản trị (Owner Console) ↗</a>
      </footer>
    </div>
  );
}
