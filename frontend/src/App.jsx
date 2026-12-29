import { useCallback, useEffect, useState } from "react";
import { ethers } from "ethers";
import OverviewStrip from "./components/OverviewStrip";
import PoolCard from "./components/PoolCard";
import ArchitectureView from "./components/ArchitectureView";
import ActivityFeed from "./components/ActivityFeed";
import AdminPanel from "./components/AdminPanel";
import {
  DEMO_ACCOUNTS,
  LOCAL_RPC_URL,
  formatCompactSupply,
  formatToken,
  getAccountLabel,
  shortAddress,
} from "./utils/format";

const contractModules = import.meta.glob("./contracts.json", { eager: true });
const rawContracts = contractModules["./contracts.json"];
const contracts = rawContracts ? rawContracts.default ?? rawContracts : null;

const TABS = [
  { id: "farming", label: "Tổng quan & Farming" },
  { id: "architecture", label: "Sơ đồ & Kiến trúc" },
  { id: "activity", label: "Nhật ký Giao dịch" },
  { id: "admin", label: "Quản trị (Owner)" },
];

export default function App() {
  const [account, setAccount] = useState("");
  const [walletMode, setWalletMode] = useState(""); // "" | "local" | "metamask"
  const [activeTab, setActiveTab] = useState("farming");
  const [presentationMode, setPresentationMode] = useState(false);

  const [blockNumber, setBlockNumber] = useState(0);
  const [chainOnline, setChainOnline] = useState(false);
  const [farmBalance, setFarmBalance] = useState(0n);
  const [rewardPerSecond, setRewardPerSecond] = useState(0n);
  const [rewardSupply, setRewardSupply] = useState(0n);
  const [rewardCap, setRewardCap] = useState(0n);
  const [totalAllocPoint, setTotalAllocPoint] = useState(0n);
  const [masterChefOwner, setMasterChefOwner] = useState("");
  const [rewardTokenOwner, setRewardTokenOwner] = useState("");
  const [pools, setPools] = useState([]);
  const [events, setEvents] = useState([]);

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", kind: "info" });
  const [error, setError] = useState("");

  const isDeployed = Boolean(contracts && contracts.masterChef?.address);
  const targetChainId = Number(contracts?.chainId || 31337);
  const allowLocalWallet = import.meta.env.DEV && targetChainId === 31337;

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
    [allowLocalWallet, walletMode]
  );

  const ensureCorrectNetwork = useCallback(async () => {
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
              rpcUrls: [LOCAL_RPC_URL],
            },
          ],
        });
      } else {
        throw switchErr;
      }
    }
    return new ethers.BrowserProvider(window.ethereum);
  }, [targetChainId]);

  const loadEvents = useCallback(
    async (provider, chef) => {
      try {
        const [
          deposits,
          withdraws,
          harvests,
          emergencies,
          poolAdded,
          poolUpdated,
          rateUpdated,
        ] = await Promise.all([
          chef.queryFilter(chef.filters.Deposit(), 0, "latest"),
          chef.queryFilter(chef.filters.Withdraw(), 0, "latest"),
          chef.queryFilter(chef.filters.Harvest(), 0, "latest"),
          chef.queryFilter(chef.filters.EmergencyWithdraw(), 0, "latest"),
          chef.queryFilter(chef.filters.PoolAdded(), 0, "latest"),
          chef.queryFilter(chef.filters.PoolUpdated(), 0, "latest"),
          chef.queryFilter(chef.filters.RewardPerSecondUpdated(), 0, "latest"),
        ]);

        const normalize = (list, type, mapArgs) =>
          list.map((ev) => ({
            id: `${ev.transactionHash}-${ev.index}`,
            type,
            blockNumber: ev.blockNumber,
            txIndex: ev.transactionIndex ?? 0,
            logIndex: ev.index ?? 0,
            txHash: ev.transactionHash,
            ...mapArgs(ev.args),
          }));

        const merged = [
          ...normalize(deposits, "Deposit", (a) => ({
            user: a.user,
            pid: Number(a.pid),
            amount: a.amount,
          })),
          ...normalize(withdraws, "Withdraw", (a) => ({
            user: a.user,
            pid: Number(a.pid),
            amount: a.amount,
          })),
          ...normalize(harvests, "Harvest", (a) => ({
            user: a.user,
            pid: Number(a.pid),
            amount: a.amount,
          })),
          ...normalize(emergencies, "EmergencyWithdraw", (a) => ({
            user: a.user,
            pid: Number(a.pid),
            amount: a.amount,
          })),
          ...normalize(poolAdded, "PoolAdded", (a) => ({
            pid: Number(a.pid),
            allocPoint: a.allocPoint.toString(),
          })),
          ...normalize(poolUpdated, "PoolUpdated", (a) => ({
            pid: Number(a.pid),
            allocPoint: a.allocPoint.toString(),
          })),
          ...normalize(rateUpdated, "RewardPerSecondUpdated", (a) => ({
            oldRate: a.oldRate,
            newRate: a.newRate,
          })),
        ];

        merged.sort((a, b) => {
          if (b.blockNumber !== a.blockNumber) return b.blockNumber - a.blockNumber;
          if (b.txIndex !== a.txIndex) return b.txIndex - a.txIndex;
          return b.logIndex - a.logIndex;
        });

        setEvents(merged.slice(0, 40));
      } catch {
        // Ignore transient event query failures
      }
    },
    []
  );

  const loadFarmData = useCallback(
    async (userOverride, modeOverride, includeEvents = false) => {
      if (!isDeployed) return;
      const targetUser = userOverride !== undefined ? userOverride : account;
      const provider = getReadProvider(modeOverride);
      if (!provider) return;

      try {
        const [network, currentBlock] = await Promise.all([
          provider.getNetwork(),
          provider.getBlockNumber(),
        ]);

        if (Number(network.chainId) !== targetChainId) {
          setChainOnline(false);
          setError(
            `Sai mạng (chainId ${network.chainId}). Vui lòng chuyển sang Hardhat (${targetChainId}).`
          );
          return;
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
          rate,
          supply,
          cap,
          totalAlloc,
          length,
          chefOwner,
          tokenOwner,
          farmBal,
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
        const loadedPools = [];
        for (let pid = 0; pid < poolCount; pid++) {
          const [info, user, pending] = await Promise.all([
            chef.poolInfo(pid),
            targetUser
              ? chef.userInfo(pid, targetUser)
              : Promise.resolve({ amount: 0n, rewardDebt: 0n }),
            targetUser
              ? chef.pendingReward(pid, targetUser)
              : Promise.resolve(0n),
          ]);

          const lpContract = new ethers.Contract(
            info.lpToken,
            contracts.lpAbi,
            provider
          );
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

          loadedPools.push({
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

        setChainOnline(true);
        setBlockNumber(currentBlock);
        setRewardPerSecond(rate);
        setRewardSupply(supply);
        setRewardCap(cap);
        setTotalAllocPoint(totalAlloc);
        setMasterChefOwner(chefOwner);
        setRewardTokenOwner(tokenOwner);
        setFarmBalance(farmBal);
        setPools(loadedPools);

        if (includeEvents) {
          await loadEvents(provider, chef);
        }
      } catch (err) {
        setChainOnline(false);
        if (targetUser) {
          setError(
            err.shortMessage || err.message || "Không tải được dữ liệu hợp đồng."
          );
        }
      }
    },
    [account, getReadProvider, isDeployed, loadEvents, targetChainId]
  );

  // Initial read-only load + periodic refresh every 3 seconds
  useEffect(() => {
    if (!isDeployed) return;
    loadFarmData(account, walletMode, true);
    const timer = setInterval(() => {
      loadFarmData(account, walletMode, activeTab === "activity");
    }, 3000);
    return () => clearInterval(timer);
  }, [account, activeTab, isDeployed, loadFarmData, walletMode]);

  const connectMetaMask = async () => {
    setError("");
    setStatus({ text: "", kind: "info" });
    if (!window.ethereum) {
      setError(
        "Chưa phát hiện ví MetaMask. Vui lòng cài MetaMask hoặc dùng Ví Local (Hardhat)."
      );
      return;
    }
    try {
      setBusy(true);
      await ensureCorrectNetwork();
      const accounts = await window.ethereum.request({
        method: "eth_requestAccounts",
      });
      if (accounts.length > 0) {
        setWalletMode("metamask");
        setAccount(accounts[0]);
        await loadFarmData(accounts[0], "metamask", true);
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

  const connectLocalAccount = async (index = 0) => {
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
      await loadFarmData(addr, "local", true);
      setStatus({
        text: `Đang dùng ${getAccountLabel(addr)} (${shortAddress(addr)}) trên Hardhat local.`,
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
        loadFarmData(accounts[0], "metamask", true);
      }
    };

    const handleChainChanged = () => {
      if (account) {
        loadFarmData(account, "metamask", true);
      }
    };

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);
    return () => {
      window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
      window.ethereum.removeListener("chainChanged", handleChainChanged);
    };
  }, [account, isDeployed, loadFarmData, walletMode]);

  const getSignerAndChef = async () => {
    const provider =
      walletMode === "local"
        ? new ethers.JsonRpcProvider(LOCAL_RPC_URL)
        : await ensureCorrectNetwork();
    const signer =
      walletMode === "local"
        ? await provider.getSigner(account)
        : await provider.getSigner();
    const chef = new ethers.Contract(
      contracts.masterChef.address,
      contracts.masterChef.abi,
      signer
    );
    return { provider, signer, chef };
  };

  const handleAction = async (type, pool, amount, onSuccess) => {
    if (!account) return;
    setError("");
    setBusy(true);

    try {
      const { signer, chef } = await getSignerAndChef();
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
      await loadFarmData(account, walletMode, true);
    } catch (err) {
      setStatus({ text: "", kind: "info" });
      setError(err.shortMessage || err.message || "Giao dịch thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const handleAdminAction = async (type, payload) => {
    if (!account) return;
    setError("");
    setBusy(true);
    try {
      const { chef } = await getSignerAndChef();
      let tx;
      let doneText = "Đã cập nhật cấu hình.";
      if (type === "updateRate") {
        setStatus({
          text: `Đang cập nhật tốc độ phát thải sang ${formatToken(payload.rate, 4)} FARM/s...`,
          kind: "info",
        });
        tx = await chef.updateRewardPerSecond(payload.rate);
        doneText = `Đã cập nhật tốc độ phát thải sang ${formatToken(payload.rate, 4)} FARM/s.`;
      } else if (type === "updateAlloc") {
        setStatus({
          text: `Đang cập nhật Pool #${payload.pid} sang ${payload.allocPoint.toString()} AllocPoint...`,
          kind: "info",
        });
        tx = await chef.set(payload.pid, payload.allocPoint, true);
        doneText = `Đã cập nhật Pool #${payload.pid} → ${payload.allocPoint.toString()} AllocPoint.`;
      }

      await tx.wait();
      setStatus({ text: doneText, kind: "success" });
      await loadFarmData(account, walletMode, true);
    } catch (err) {
      setStatus({ text: "", kind: "info" });
      setError(err.shortMessage || err.message || "Cập nhật thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const isOwnerConnected =
    Boolean(account && masterChefOwner) &&
    account.toLowerCase() === masterChefOwner.toLowerCase();

  return (
    <div className={`app-shell ${presentationMode ? "presentation-mode" : ""}`}>
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
              <path d="M3 7l9 5 9-5" />
              <path d="M12 22V12" />
            </svg>
          </div>
          <div>
            <div className="brand-title-row">
              <h1>MasterChef Yield Farming</h1>
              <span className={`live-chip ${chainOnline ? "" : "offline"}`}>
                <span className="pulse-dot" />
                {chainOnline ? `LIVE · #${blockNumber}` : "OFFLINE"}
              </span>
            </div>
            <p className="brand-subtitle">
              Hệ thống farm token đa pool theo giây · Solidity 0.8.24 · Chain #{targetChainId}
            </p>
          </div>
        </div>

        <div className="topbar-controls">
          <button
            type="button"
            className={`btn btn-ghost btn-sm ${presentationMode ? "active" : ""}`}
            onClick={() => setPresentationMode((v) => !v)}
            title="Phóng to chữ và mở rộng bố cục để dễ nhìn trên máy chiếu"
          >
            {presentationMode ? "Đang trình chiếu" : "Chế độ trình chiếu"}
          </button>

          {allowLocalWallet && walletMode === "local" && (
            <div className="account-switcher" role="group" aria-label="Chuyển ví demo nhanh">
              {DEMO_ACCOUNTS.map((demo) => {
                const active =
                  account.toLowerCase() === demo.address.toLowerCase();
                return (
                  <button
                    key={demo.index}
                    type="button"
                    className={`switcher-btn ${active ? "active" : ""}`}
                    disabled={busy}
                    onClick={() => connectLocalAccount(demo.index)}
                    title={`${demo.label} (${demo.role}) — ${demo.address}`}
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
                  onClick={() => connectLocalAccount(0)}
                >
                  Ví Local (Hardhat)
                </button>
              )}
              <button
                type="button"
                className="btn btn-surface btn-sm"
                disabled={busy || !isDeployed}
                onClick={connectMetaMask}
              >
                Kết nối MetaMask
              </button>
            </>
          ) : (
            <>
              <div className="wallet-badge">
                <span className={`wallet-role ${isOwnerConnected ? "" : "user"}`}>
                  {isOwnerConnected ? "Owner" : "User"}
                </span>
                <span className="mono">{shortAddress(account)}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={disconnectWallet}
              >
                Ngắt kết nối
              </button>
            </>
          )}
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

      <nav className="tabs-bar" aria-label="Điều hướng chính">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`tab-btn ${activeTab === tab.id ? "active" : ""}`}
            onClick={() => {
              setActiveTab(tab.id);
              if (tab.id === "activity") {
                loadFarmData(account, walletMode, true);
              }
            }}
          >
            <span>{tab.label}</span>
            {tab.id === "activity" && events.length > 0 && (
              <span className="tab-count">{events.length}</span>
            )}
            {tab.id === "farming" && pools.length > 0 && (
              <span className="tab-count">{pools.length}</span>
            )}
          </button>
        ))}
      </nav>

      {isDeployed && activeTab === "farming" && (
        <>
          {!account ? (
            <section className="hero-stage">
              <div className="hero-card">
                <div>
                  <p className="eyebrow">DEMO TRỰC TIẾP · LOCAL BLOCKCHAIN</p>
                  <h2>Stake LP Token, nhận thưởng FARM mỗi giây.</h2>
                  <p className="hero-desc">
                    Toàn bộ logic phân chia phần thưởng chạy tự động trong smart
                    contract <code>MasterChef.sol</code> — không có máy chủ trung
                    gian, không thể sửa đổi tỷ lệ thưởng lén lút. Chọn{" "}
                    <strong>Ví Local</strong> để demo chuyển nhanh giữa{" "}
                    <code>Admin #0</code>, <code>Alice #1</code>,{" "}
                    <code>Bob #2</code> hoặc kết nối <strong>MetaMask</strong>.
                  </p>
                </div>

                <div className="hero-actions">
                  {allowLocalWallet && (
                    <button
                      type="button"
                      className="btn btn-amber btn-lg"
                      disabled={busy}
                      onClick={() => connectLocalAccount(0)}
                    >
                      Bắt đầu Demo · Ví Local (#0)
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-surface btn-lg"
                    disabled={busy}
                    onClick={connectMetaMask}
                  >
                    Kết nối MetaMask
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-lg"
                    onClick={() => setActiveTab("architecture")}
                  >
                    Xem sơ đồ kiến trúc
                  </button>
                </div>
              </div>

              <div className="hero-stats-side">
                <div className="hero-stat-box accent">
                  <span>Tốc độ phát thải</span>
                  <strong>{formatToken(rewardPerSecond, 2)} FARM/s</strong>
                  <small>Tự mine mỗi 3 giây/block</small>
                </div>
                <div className="hero-stat-box">
                  <span>Tổng cung tối đa</span>
                  <strong>{formatCompactSupply(rewardCap)}</strong>
                  <small>ERC20Capped bảo vệ lạm phát</small>
                </div>
                <div className="hero-stat-box">
                  <span>Pool đang hoạt động</span>
                  <strong>{pools.length || 2} Pools</strong>
                  <small>LP1 (1000) · LP2 (500) Alloc</small>
                </div>
                <div className="hero-stat-box">
                  <span>Sự kiện đã ghi</span>
                  <strong>{events.length} Events</strong>
                  <small>Đọc trực tiếp từ chain log</small>
                </div>
              </div>
            </section>
          ) : (
            <OverviewStrip
              rewardPerSecond={rewardPerSecond}
              rewardSupply={rewardSupply}
              rewardCap={rewardCap}
              totalAllocPoint={totalAllocPoint}
              blockNumber={blockNumber}
              farmBalance={farmBalance}
              pools={pools}
              account={account}
            />
          )}

          {account && (
            <main className="pools-grid">
              {pools.map((pool) => (
                <PoolCard
                  key={pool.pid}
                  pool={pool}
                  totalAllocPoint={totalAllocPoint}
                  rewardPerSecond={rewardPerSecond}
                  busy={busy}
                  onAction={handleAction}
                />
              ))}
            </main>
          )}
        </>
      )}

      {isDeployed && activeTab === "architecture" && (
        <ArchitectureView
          contracts={contracts}
          masterChefOwner={masterChefOwner}
          rewardTokenOwner={rewardTokenOwner}
          rewardPerSecond={rewardPerSecond}
          rewardCap={rewardCap}
          totalAllocPoint={totalAllocPoint}
        />
      )}

      {isDeployed && activeTab === "activity" && (
        <ActivityFeed
          events={events}
          pools={pools}
          busy={busy}
          onRefresh={() => loadFarmData(account, walletMode, true)}
        />
      )}

      {isDeployed && activeTab === "admin" && (
        <AdminPanel
          account={account}
          masterChefOwner={masterChefOwner}
          rewardTokenOwner={rewardTokenOwner}
          rewardPerSecond={rewardPerSecond}
          pools={pools}
          busy={busy}
          onAdminAction={handleAdminAction}
          allowLocalWallet={allowLocalWallet}
          onSwitchDemoAccount={(idx) => connectLocalAccount(idx)}
        />
      )}
    </div>
  );
}
