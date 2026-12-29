import { useCallback, useEffect, useRef, useState } from "react";
import { ethers } from "ethers";
import ActivityFeed from "./components/ActivityFeed";
import ArchitectureView from "./components/ArchitectureView";
import { MasterChefLogo } from "./components/TokenIcons";
import {
  DEMO_ACCOUNTS,
  LOCAL_RPC_URL,
  calcPct,
  formatCompactSupply,
  formatToken,
  getAccountLabel,
  parseInput,
  shortAddress,
} from "./utils/format";
import {
  allowLocalWallet,
  contracts,
  ensureMetamaskNetwork,
  fetchProtocolSnapshot,
  isDeployed,
  queryMasterChefEvents,
  targetChainId,
} from "./utils/onchain";

const ADMIN_TABS = [
  { id: "controls", label: "Điều khiển Giao thức" },
  { id: "pools", label: "Quản lý & Thêm Pool" },
  { id: "architecture", label: "Sơ đồ & Kiến trúc" },
  { id: "security", label: "Kiểm tra Quyền & Bảo mật" },
  { id: "logs", label: "Nhật ký Quản trị" },
];

export default function AdminApp() {
  const [account, setAccount] = useState("");
  const [walletMode, setWalletMode] = useState(""); // "" | "local" | "metamask"
  const [activeTab, setActiveTab] = useState("controls");
  const [presentationMode, setPresentationMode] = useState(false);

  const [blockNumber, setBlockNumber] = useState(0);
  const [chainOnline, setChainOnline] = useState(false);
  const [rewardPerSecond, setRewardPerSecond] = useState(0n);
  const [rewardSupply, setRewardSupply] = useState(0n);
  const [rewardCap, setRewardCap] = useState(0n);
  const [totalAllocPoint, setTotalAllocPoint] = useState(0n);
  const [masterChefOwner, setMasterChefOwner] = useState("");
  const [rewardTokenOwner, setRewardTokenOwner] = useState("");
  const [pools, setPools] = useState([]);
  const [events, setEvents] = useState([]);

  const [rateInput, setRateInput] = useState("");
  const [allocDrafts, setAllocDrafts] = useState({});
  const [newPoolLp, setNewPoolLp] = useState("");
  const [newPoolAlloc, setNewPoolAlloc] = useState("300");

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", kind: "info" });
  const [error, setError] = useState("");
  const prevBlockRef = useRef(-1);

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

  const loadData = useCallback(
    async (modeOverride, includeEvents = true, forceEvents = false) => {
      if (!isDeployed) return;
      const provider = getReadProvider(modeOverride);
      if (!provider) return;

      try {
        const snap = await fetchProtocolSnapshot(provider, "");
        if (prevBlockRef.current >= 0 && snap.blockNumber < prevBlockRef.current) {
          setAllocDrafts({});
        }
        prevBlockRef.current = snap.blockNumber;
        setChainOnline(true);
        setBlockNumber(snap.blockNumber);
        setRewardPerSecond(snap.rewardPerSecond);
        setRewardSupply(snap.rewardSupply);
        setRewardCap(snap.rewardCap);
        setTotalAllocPoint(snap.totalAllocPoint);
        setMasterChefOwner(snap.masterChefOwner);
        setRewardTokenOwner(snap.rewardTokenOwner);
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
        if (err.code === "WRONG_NETWORK") {
          setError(err.message);
        }
      }
    },
    [getReadProvider]
  );

  useEffect(() => {
    if (!isDeployed) return;
    loadData(walletMode, true);
    const timer = setInterval(() => {
      loadData(walletMode, activeTab === "logs");
    }, 3000);
    return () => clearInterval(timer);
  }, [activeTab, loadData, walletMode]);

  useEffect(() => {
    if (rewardPerSecond > 0n) {
      setRateInput(ethers.formatUnits(rewardPerSecond, 18));
    }
  }, [rewardPerSecond]);

  useEffect(() => {
    setAllocDrafts((prev) => {
      const next = { ...prev };
      for (const p of pools) {
        if (next[p.pid] === undefined) {
          next[p.pid] = p.allocPoint.toString();
        }
      }
      return next;
    });
  }, [pools]);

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
      await loadData("local", true);
      setStatus({
        text: `Đã kết nối ví ${getAccountLabel(addr)} (${shortAddress(addr)}) trên Hardhat local.`,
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

  const connectMetaMask = async () => {
    setError("");
    setStatus({ text: "", kind: "info" });
    if (!window.ethereum) {
      setError(
        "Chưa phát hiện ví MetaMask. Vui lòng cài MetaMask hoặc kết nối Ví Local (Admin #0)."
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
        await loadData("metamask", true);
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

  const disconnectWallet = () => {
    setAccount("");
    setWalletMode("");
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
        loadData("metamask", true);
      }
    };
    const handleChainChanged = () => loadData("metamask", true);
    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);
    return () => {
      window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
      window.ethereum.removeListener("chainChanged", handleChainChanged);
    };
  }, [loadData, walletMode]);

  const isOwner =
    Boolean(account && masterChefOwner) &&
    account.toLowerCase() === masterChefOwner.toLowerCase();

  const tokenOwnedByChef =
    Boolean(rewardTokenOwner && contracts?.masterChef?.address) &&
    rewardTokenOwner.toLowerCase() ===
      contracts.masterChef.address.toLowerCase();

  const getChefSigner = async () => {
    const provider =
      walletMode === "local"
        ? new ethers.JsonRpcProvider(LOCAL_RPC_URL)
        : await ensureMetamaskNetwork(LOCAL_RPC_URL);
    const signer =
      walletMode === "local"
        ? await provider.getSigner(account)
        : await provider.getSigner();
    return new ethers.Contract(
      contracts.masterChef.address,
      contracts.masterChef.abi,
      signer
    );
  };

  const runOwnerTx = async (label, exec, onDone) => {
    setError("");
    setBusy(true);
    try {
      setStatus({ text: `Đang thực thi: ${label}...`, kind: "info" });
      const chef = await getChefSigner();
      const tx = await exec(chef);
      await tx.wait();
      setStatus({ text: `Hoàn tất: ${label}.`, kind: "success" });
      if (onDone) onDone();
      await loadData(walletMode, true);
    } catch (err) {
      setStatus({ text: "", kind: "info" });
      setError(err.shortMessage || err.message || "Giao dịch quản trị thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const parsedRate = parseInput(rateInput);
  const newPoolAllocValid = /^\d+$/.test(newPoolAlloc.trim());
  const newPoolLpValid = ethers.isAddress(newPoolLp.trim());
  const adminEvents = events.filter((e) =>
    ["PoolAdded", "PoolUpdated", "RewardPerSecondUpdated"].includes(e.type)
  );
  const supplyPct = calcPct(rewardSupply, rewardCap);

  return (
    <div
      className={`app-shell owner-console ${
        presentationMode ? "presentation-mode" : ""
      }`}
    >
      <header className="topbar">
        <div className="brand-group">
          <MasterChefLogo variant="owner" />
          <div>
            <div className="brand-title-row">
              <h1>MasterChef Kitchen</h1>
              <span className="portal-chip owner">OWNER ONLY</span>
              <span className={`live-chip ${chainOnline ? "" : "offline"}`}>
                <span className="pulse-dot" />
                {chainOnline ? `LIVE · #${blockNumber}` : "OFFLINE"}
              </span>
            </div>
            <p className="brand-subtitle">
              Cổng quản trị nội bộ · Các hàm <code>onlyOwner</code> của MasterChef · Chain #{targetChainId}
            </p>
          </div>
        </div>

        <div className="topbar-controls">
          <button
            type="button"
            className={`btn btn-ghost btn-sm ${presentationMode ? "active" : ""}`}
            onClick={() => setPresentationMode((v) => !v)}
          >
            {presentationMode ? "Đang trình chiếu" : "Trình chiếu"}
          </button>

          <a className="btn btn-ghost btn-sm portal-link" href="/">
            ← Giao diện User
          </a>

          {allowLocalWallet && walletMode === "local" && (
            <div className="account-switcher" role="group" aria-label="Thử quyền với các ví demo">
              {DEMO_ACCOUNTS.slice(0, 2).map((demo) => {
                const active =
                  account.toLowerCase() === demo.address.toLowerCase();
                return (
                  <button
                    key={demo.index}
                    type="button"
                    className={`switcher-btn ${active ? "active" : ""}`}
                    disabled={busy}
                    onClick={() => connectLocalAccount(demo.index)}
                    title={`Kiểm tra quyền với ${demo.label}`}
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
                  className="btn btn-steel btn-sm"
                  disabled={busy || !isDeployed}
                  onClick={() => connectLocalAccount(0)}
                >
                  Kết nối Admin #0
                </button>
              )}
              <button
                type="button"
                className="btn btn-surface btn-sm"
                disabled={busy || !isDeployed}
                onClick={connectMetaMask}
              >
                MetaMask
              </button>
            </>
          ) : (
            <>
              <div className="wallet-badge">
                <span className={`wallet-role ${isOwner ? "" : "denied"}`}>
                  {isOwner ? "Verified Owner" : "No Access"}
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
              >
                ×
              </button>
            </div>
          )}
        </div>
      )}

      {/* Protocol-wide Owner KPIs */}
      <section className="kpi-grid" style={{ marginBottom: 22 }}>
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Tốc độ phát thải</span>
            <span className="mono">RATE</span>
          </div>
          <div className="kpi-value steel">
            {formatToken(rewardPerSecond, 4)} <small style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>FARM/s</small>
          </div>
          <div className="kpi-sub">
            ≈ {formatToken(rewardPerSecond * 86400n, 0)} FARM/ngày
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Đã mint / Trần cung</span>
            <span className="mono">ERC20CAPPED</span>
          </div>
          <div className="kpi-value">
            {formatToken(rewardSupply, 2)}
            <small style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
              {" "}/ {formatCompactSupply(rewardCap)}
            </small>
          </div>
          <div className="supply-track">
            <div
              className="supply-fill steel"
              style={{ width: `${Math.min(100, Math.max(supplyPct, rewardSupply > 0n ? 1.5 : 0))}%` }}
            />
          </div>
          <div className="kpi-sub">{supplyPct.toFixed(5)}% đã phát hành</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Số Pool &amp; Tổng Alloc</span>
            <span className="mono">POOLS</span>
          </div>
          <div className="kpi-value">
            {pools.length} Pools
            <small style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
              {" "}· {totalAllocPoint.toString()} pts
            </small>
          </div>
          <div className="kpi-sub">
            {pools.map((p) => `${p.symbol}: ${formatToken(p.totalStaked, 1)}`).join(" | ") || "—"}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Trạng thái Owner</span>
            <span className="mono">AUTH</span>
          </div>
          <div className={`kpi-value ${isOwner ? "emerald" : "amber"}`}>
            {isOwner ? "Hợp lệ" : account ? "Bị chặn" : "Chờ ký"}
          </div>
          <div className="kpi-sub">
            Owner: {masterChefOwner ? shortAddress(masterChefOwner) : "—"}
          </div>
        </div>
      </section>

      {/* Strict Access Gate when not verified Owner */}
      {!isOwner ? (
        <section className="access-gate">
          <div className="access-gate-icon" aria-hidden="true">
            {account ? "✕" : "⛨"}
          </div>
          <div>
            <p className="eyebrow" style={{ color: "var(--accent-steel)" }}>
              XÁC MINH QUYỀN TRUY CẬP · ONLYOWNER
            </p>
            <h2>
              {account
                ? `Ví ${getAccountLabel(account)} không có quyền Quản trị.`
                : "Kết nối ví Owner để mở bảng điều khiển."}
            </h2>
            <p className="hero-desc">
              {account ? (
                <>
                  Cổng này chỉ cho phép địa chỉ{" "}
                  <code>{masterChefOwner}</code> (Owner hiện tại của{" "}
                  <code>MasterChef</code>) thực hiện thay đổi. Kể cả khi gọi
                  trực tiếp qua code, modifier <code>onlyOwner</code> trên smart
                  contract vẫn sẽ từ chối (<code>revert</code>).
                </>
              ) : (
                <>
                  Tách biệt hoàn toàn khỏi giao diện người dùng (<code>/</code>
                  ). Hãy kết nối đúng ví{" "}
                  <code>{shortAddress(masterChefOwner) || "Admin #0"}</code> để
                  điều chỉnh <code>rewardPerSecond</code>, <code>allocPoint</code>{" "}
                  và thêm pool mới.
                </>
              )}
            </p>
          </div>
          <div className="hero-actions">
            {allowLocalWallet && (
              <button
                type="button"
                className="btn btn-steel btn-lg"
                disabled={busy || !isDeployed}
                onClick={() => connectLocalAccount(0)}
              >
                Kết nối đúng ví Admin #0
              </button>
            )}
            <button
              type="button"
              className="btn btn-surface btn-lg"
              disabled={busy || !isDeployed}
              onClick={connectMetaMask}
            >
              Kết nối MetaMask
            </button>
            <a className="btn btn-ghost btn-lg portal-link" href="/">
              ← Quay về Giao diện User
            </a>
          </div>
        </section>
      ) : (
        <>
          <nav className="tabs-bar" aria-label="Điều hướng cổng quản trị">
            {ADMIN_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`tab-btn ${activeTab === tab.id ? "active" : ""}`}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === "logs") loadData(walletMode, true);
                }}
              >
                <span>{tab.label}</span>
                {tab.id === "pools" && (
                  <span className="tab-count">{pools.length}</span>
                )}
                {tab.id === "logs" && adminEvents.length > 0 && (
                  <span className="tab-count">{adminEvents.length}</span>
                )}
              </button>
            ))}
          </nav>

          {activeTab === "controls" && (
            <div className="admin-grid">
              <div className="admin-card">
                <h3>1. Tốc độ phát thải (<code>updateRewardPerSecond</code>)</h3>
                <p>
                  Thay đổi lượng <code>FARM</code> in ra mỗi giây trên toàn hệ
                  thống. Hợp đồng tự gọi <code>massUpdatePools()</code> để chốt
                  thưởng cũ trước khi áp dụng tốc độ mới.
                </p>
                <div className="input-row">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={rateInput}
                    disabled={busy}
                    onChange={(e) => setRateInput(e.target.value)}
                    placeholder="Ví dụ: 2"
                  />
                  <button
                    type="button"
                    className="btn btn-steel"
                    disabled={busy || parsedRate === null || parsedRate === 0n}
                    onClick={() =>
                      runOwnerTx(
                        `Cập nhật rewardPerSecond → ${formatToken(parsedRate, 4)} FARM/s`,
                        (chef) => chef.updateRewardPerSecond(parsedRate)
                      )
                    }
                  >
                    Cập nhật
                  </button>
                </div>
                <div className="preset-chips">
                  {["0.5", "1", "2", "5", "10"].map((val) => (
                    <button
                      key={val}
                      type="button"
                      className="chip-btn"
                      disabled={busy}
                      onClick={() => setRateInput(val)}
                    >
                      {val} FARM/s
                    </button>
                  ))}
                </div>
                <div className="allowance-note">
                  Hiện tại: {formatToken(rewardPerSecond, 4)} FARM/s · Mở tab{" "}
                  <strong>Giao diện User (/)</strong> để thấy cập nhật live sau 3s.
                </div>
              </div>

              <div className="admin-card">
                <h3>2. Trọng số phân bổ Pool (<code>set</code>)</h3>
                <p>
                  Điều chỉnh <code>allocPoint</code> giữa các pool. Thay đổi sẽ
                  tính lại tỷ lệ nhận thưởng ngay lập tức trên thanh phân bổ của
                  người dùng.
                </p>
                {pools.map((pool) => {
                  const draft =
                    allocDrafts[pool.pid] ?? pool.allocPoint.toString();
                  const isValid = /^\d+$/.test(draft.trim());
                  const draftVal = isValid ? BigInt(draft.trim()) : pool.allocPoint;
                  const newTotal =
                    totalAllocPoint - pool.allocPoint + draftVal;
                  const newPct = calcPct(draftVal, newTotal);
                  const currentPct = calcPct(pool.allocPoint, totalAllocPoint);

                  return (
                    <div key={pool.pid} className="pool-alloc-edit-row">
                      <div className="label">
                        Pool #{pool.pid} · {pool.symbol}
                        <small>
                          {currentPct.toFixed(1)}% →{" "}
                          <strong style={{ color: "var(--accent-steel)" }}>
                            {newPct.toFixed(1)}%
                          </strong>
                        </small>
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="admin-input"
                        value={draft}
                        disabled={busy}
                        onChange={(e) =>
                          setAllocDrafts((prev) => ({
                            ...prev,
                            [pool.pid]: e.target.value,
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={busy || !isValid}
                        onClick={() =>
                          runOwnerTx(
                            `Cập nhật Pool #${pool.pid} (${pool.symbol}) → ${draftVal.toString()} AllocPoint`,
                            (chef) => chef.set(pool.pid, draftVal, true),
                            () =>
                              setAllocDrafts((prev) => ({
                                ...prev,
                                [pool.pid]: draftVal.toString(),
                              }))
                          )
                        }
                      >
                        Lưu
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "pools" && (
            <div className="admin-grid">
              <div className="admin-card">
                <h3>Danh sách Pool hiện có ({pools.length})</h3>
                <div className="feed-table-wrap">
                  <table className="feed-table">
                    <thead>
                      <tr>
                        <th>PID</th>
                        <th>Token</th>
                        <th>AllocPoint</th>
                        <th>Tỷ lệ</th>
                        <th>TVL (Staked)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pools.map((p) => {
                        const pct = calcPct(p.allocPoint, totalAllocPoint);
                        return (
                          <tr key={p.pid}>
                            <td className="mono">#{p.pid}</td>
                            <td>
                              <strong>{p.symbol}</strong>
                              <div className="allowance-note">
                                {shortAddress(p.lpAddress)}
                              </div>
                            </td>
                            <td className="mono">{p.allocPoint.toString()}</td>
                            <td className="mono">{pct.toFixed(1)}%</td>
                            <td className="mono">
                              {formatToken(p.totalStaked, 2)} {p.symbol}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="admin-card">
                <h3>Thêm Pool mới (<code>add</code>)</h3>
                <p>
                  Đăng ký một token LP ERC-20 mới vào <code>MasterChef</code>.
                  Hợp đồng có kiểm tra <code>!poolExists[lpToken]</code> để chặn
                  thêm trùng pool gây lỗi chia thưởng.
                </p>
                <div className="input-block">
                  <label className="allowance-note" htmlFor="new-lp-addr">
                    Địa chỉ hợp đồng LP Token (ERC-20)
                  </label>
                  <input
                    id="new-lp-addr"
                    type="text"
                    className="admin-input"
                    value={newPoolLp}
                    disabled={busy}
                    onChange={(e) => setNewPoolLp(e.target.value)}
                    placeholder="0x..."
                  />
                </div>
                <div className="input-block">
                  <label className="allowance-note" htmlFor="new-lp-alloc">
                    Trọng số AllocPoint
                  </label>
                  <input
                    id="new-lp-alloc"
                    type="text"
                    inputMode="numeric"
                    className="admin-input"
                    value={newPoolAlloc}
                    disabled={busy}
                    onChange={(e) => setNewPoolAlloc(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-steel"
                  disabled={busy || !newPoolLpValid || !newPoolAllocValid}
                  onClick={() =>
                    runOwnerTx(
                      `Thêm pool mới (${shortAddress(newPoolLp.trim())}, ${newPoolAlloc.trim()} Alloc)`,
                      (chef) =>
                        chef.add(
                          BigInt(newPoolAlloc.trim()),
                          newPoolLp.trim(),
                          true
                        ),
                      () => setNewPoolLp("")
                    )
                  }
                >
                  Thêm Pool mới
                </button>
              </div>
            </div>
          )}

          {activeTab === "architecture" && (
            <ArchitectureView
              contracts={contracts}
              masterChefOwner={masterChefOwner}
              rewardTokenOwner={rewardTokenOwner}
              rewardPerSecond={rewardPerSecond}
              rewardCap={rewardCap}
              totalAllocPoint={totalAllocPoint}
            />
          )}

          {activeTab === "security" && (
            <div className="arch-card">
              <h2>Kiểm tra Quyền &amp; Kiến trúc Bảo mật Production</h2>
              <p className="lead">
                Những điểm quan trọng để trả lời câu hỏi bảo mật khi thuyết trình.
              </p>
              <div className="audit-grid">
                <div className="audit-item ok">
                  <span className="audit-tag">PASS · ON-CHAIN</span>
                  <strong>RewardToken.owner() == MasterChef</strong>
                  <p>
                    <code>{rewardTokenOwner}</code> — Admin cá nhân không thể tự
                    in token FARM ngoài luật của hợp đồng.
                  </p>
                </div>
                <div className="audit-item ok">
                  <span className="audit-tag">PASS · ON-CHAIN</span>
                  <strong>Chặn gọi trái phép bằng modifier onlyOwner</strong>
                  <p>
                    Mọi hàm <code>add</code>, <code>set</code>,{" "}
                    <code>updateRewardPerSecond</code> đều kiểm tra quyền trực
                    tiếp trong Solidity, không phụ thuộc việc ẩn nút trên web.
                  </p>
                </div>
                <div className="audit-item info">
                  <span className="audit-tag">PRODUCTION NOTE</span>
                  <strong>Nâng cấp lên Multisig + Timelock</strong>
                  <p>
                    Ở bản triển khai thật, quyền <code>MasterChef.owner()</code>{" "}
                    sẽ giao cho ví đa chữ ký (Safe) + Timelock (24–48h) thay vì 1
                    ví đơn lẻ như <code>Admin #0</code>.
                  </p>
                </div>
                <div className={`audit-item ${tokenOwnedByChef ? "ok" : "warn"}`}>
                  <span className="audit-tag">
                    {tokenOwnedByChef ? "PASS · CAP" : "CHECK"}
                  </span>
                  <strong>Giới hạn tổng cung ERC20Capped</strong>
                  <p>
                    Trần tối đa <code>{formatCompactSupply(rewardCap)} FARM</code>
                    ; hàm <code>_safeRewardMint()</code> tự giới hạn khi chạm trần
                    để người dùng luôn rút được LP gốc.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === "logs" && (
            <ActivityFeed
              events={events}
              pools={pools}
              currentAccount={account}
              busy={busy}
              onRefresh={() => loadData(walletMode, true, true)}
            />
          )}
        </>
      )}

      <footer className="app-footer">
        <span>
          MasterChef Owner Console (<code>/admin.html</code>) · Quyền thực thi:{" "}
          <code>{shortAddress(masterChefOwner) || "—"}</code>
        </span>
        <a href="/">← Quay lại Giao diện User (Public dApp)</a>
      </footer>
    </div>
  );
}
