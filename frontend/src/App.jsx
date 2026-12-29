import { useCallback, useEffect, useState } from "react";
import { ethers } from "ethers";

const contractModules = import.meta.glob("./contracts.json", { eager: true });
const rawContracts = contractModules["./contracts.json"];
const contracts = rawContracts ? rawContracts.default ?? rawContracts : null;

function formatToken(value, maxDecimals = 4) {
  if (value === undefined || value === null) return "0";
  const str = ethers.formatUnits(value, 18);
  const [whole, frac = ""] = str.split(".");
  const trimmed = frac.slice(0, maxDecimals).replace(/0+$/, "");
  return trimmed ? `${whole}.${trimmed}` : whole;
}

function parseInput(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return 0n;
  try {
    const parsed = ethers.parseUnits(trimmed, 18);
    return parsed > 0n ? parsed : 0n;
  } catch {
    return null;
  }
}

function shortAddress(addr) {
  if (!addr) return "";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function PoolCard({ pool, busy, onAction }) {
  const [amountInput, setAmountInput] = useState("");
  const parsedAmount = parseInput(amountInput);
  const needsApprove =
    parsedAmount !== null && parsedAmount > 0n && pool.allowance < parsedAmount;
  const invalidAmount = parsedAmount === null || parsedAmount === 0n;

  return (
    <div className="pool-card">
      <div className="pool-header">
        <div>
          <span className="pool-badge">Pool #{pool.pid}</span>
          <h2>{pool.symbol}</h2>
        </div>
        <div className="pool-alloc">Alloc: {pool.allocPoint.toString()}</div>
      </div>

      <div className="pool-stats">
        <div className="stat-row">
          <span>Tổng đã stake</span>
          <strong>
            {formatToken(pool.totalStaked)} {pool.symbol}
          </strong>
        </div>
        <div className="stat-row">
          <span>Số dư ví</span>
          <strong>
            {formatToken(pool.lpBalance)} {pool.symbol}
          </strong>
        </div>
        <div className="stat-row">
          <span>Bạn đã stake</span>
          <strong>
            {formatToken(pool.userStaked)} {pool.symbol}
          </strong>
        </div>
        <div className="stat-row highlight">
          <span>Phần thưởng chờ (FARM)</span>
          <strong>{formatToken(pool.pending, 6)} FARM</strong>
        </div>
      </div>

      <div className="input-group">
        <input
          type="text"
          inputMode="decimal"
          placeholder={`Nhập số lượng ${pool.symbol}`}
          value={amountInput}
          disabled={busy}
          onChange={(e) => setAmountInput(e.target.value)}
        />
        <button
          type="button"
          className="btn-ghost"
          disabled={busy}
          onClick={() => setAmountInput(ethers.formatUnits(pool.lpBalance, 18))}
        >
          Max ví
        </button>
      </div>
      {parsedAmount === null && (
        <p className="field-error">Số lượng không hợp lệ.</p>
      )}

      <div className="actions-grid">
        <button
          type="button"
          className="btn-secondary"
          disabled={busy}
          onClick={() => onAction("faucet", pool)}
        >
          Faucet (+100 LP)
        </button>

        {needsApprove && (
          <button
            type="button"
            className="btn-warning"
            disabled={busy}
            onClick={() => onAction("approve", pool, parsedAmount)}
          >
            Approve
          </button>
        )}

        <button
          type="button"
          className="btn-primary"
          disabled={busy || invalidAmount || needsApprove}
          onClick={() =>
            onAction("deposit", pool, parsedAmount, () => setAmountInput(""))
          }
        >
          Deposit
        </button>

        <button
          type="button"
          className="btn-secondary"
          disabled={busy || invalidAmount}
          onClick={() =>
            onAction("withdraw", pool, parsedAmount, () => setAmountInput(""))
          }
        >
          Withdraw
        </button>

        <button
          type="button"
          className="btn-success"
          disabled={busy || pool.pending === 0n}
          onClick={() => onAction("harvest", pool)}
        >
          Harvest
        </button>

        <button
          type="button"
          className="btn-danger"
          disabled={busy || pool.userStaked === 0n}
          onClick={() => onAction("emergency", pool)}
        >
          Emergency Withdraw
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const [account, setAccount] = useState("");
  const [farmBalance, setFarmBalance] = useState(0n);
  const [rewardPerSecond, setRewardPerSecond] = useState(0n);
  const [pools, setPools] = useState([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const isDeployed = Boolean(contracts && contracts.masterChef?.address);
  const targetChainId = Number(contracts?.chainId || 31337);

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
              rpcUrls: ["http://127.0.0.1:8545"],
            },
          ],
        });
      } else {
        throw switchErr;
      }
    }
    return new ethers.BrowserProvider(window.ethereum);
  }, [targetChainId]);

  const loadFarmData = useCallback(
    async (userAddress) => {
      if (!isDeployed || !window.ethereum || !userAddress) return;
      try {
        const provider = new ethers.BrowserProvider(window.ethereum);
        const network = await provider.getNetwork();
        if (Number(network.chainId) !== targetChainId) {
          setError(`Sai mạng (chainId ${network.chainId}). Vui lòng chuyển sang Hardhat (${targetChainId}).`);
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

        const [farmBal, rate, length] = await Promise.all([
          rewardToken.balanceOf(userAddress),
          chef.rewardPerSecond(),
          chef.poolLength(),
        ]);

        const poolCount = Number(length);
        const loadedPools = [];
        for (let pid = 0; pid < poolCount; pid++) {
          const [info, user, pending] = await Promise.all([
            chef.poolInfo(pid),
            chef.userInfo(pid, userAddress),
            chef.pendingReward(pid, userAddress),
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
            lpContract.balanceOf(userAddress),
            lpContract.allowance(userAddress, contracts.masterChef.address),
          ]);

          loadedPools.push({
            pid,
            lpAddress: info.lpToken,
            symbol,
            allocPoint: info.allocPoint,
            totalStaked: info.totalStaked,
            userStaked: user.amount,
            pending,
            lpBalance,
            allowance,
          });
        }

        setFarmBalance(farmBal);
        setRewardPerSecond(rate);
        setPools(loadedPools);
        setError("");
      } catch (err) {
        setError(err.shortMessage || err.message || "Không tải được dữ liệu hợp đồng.");
      }
    },
    [isDeployed, targetChainId]
  );

  const connectWallet = async () => {
    setError("");
    if (!window.ethereum) {
      setError("Chưa phát hiện ví Web3 (MetaMask). Vui lòng cài đặt MetaMask để tiếp tục.");
      return;
    }
    try {
      setBusy(true);
      await ensureCorrectNetwork();
      const accounts = await window.ethereum.request({
        method: "eth_requestAccounts",
      });
      if (accounts.length > 0) {
        setAccount(accounts[0]);
        await loadFarmData(accounts[0]);
      }
    } catch (err) {
      setError(err.shortMessage || err.message || "Kết nối ví thất bại.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!window.ethereum || !isDeployed) return;

    const handleAccountsChanged = (accounts) => {
      if (accounts.length === 0) {
        setAccount("");
        setPools([]);
      } else {
        setAccount(accounts[0]);
        loadFarmData(accounts[0]);
      }
    };

    const handleChainChanged = () => {
      if (account) {
        loadFarmData(account);
      }
    };

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);
    return () => {
      window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
      window.ethereum.removeListener("chainChanged", handleChainChanged);
    };
  }, [account, isDeployed, loadFarmData]);

  useEffect(() => {
    if (!account || !isDeployed) return;
    const timer = setInterval(() => {
      loadFarmData(account);
    }, 3000);
    return () => clearInterval(timer);
  }, [account, isDeployed, loadFarmData]);

  const handleAction = async (type, pool, amount, onSuccess) => {
    if (!account) return;
    setError("");
    setStatus("");
    setBusy(true);

    try {
      const provider = await ensureCorrectNetwork();
      const signer = await provider.getSigner();
      const chef = new ethers.Contract(
        contracts.masterChef.address,
        contracts.masterChef.abi,
        signer
      );
      const lp = new ethers.Contract(pool.lpAddress, contracts.lpAbi, signer);

      let tx;
      if (type === "faucet") {
        setStatus(`Đang mint 100 ${pool.symbol}...`);
        tx = await lp.mint(account, ethers.parseUnits("100", 18));
      } else if (type === "approve") {
        setStatus(`Đang approve ${pool.symbol}...`);
        tx = await lp.approve(contracts.masterChef.address, amount);
      } else if (type === "deposit") {
        setStatus(`Đang stake vào Pool #${pool.pid}...`);
        tx = await chef.deposit(pool.pid, amount);
      } else if (type === "withdraw") {
        setStatus(`Đang rút LP từ Pool #${pool.pid}...`);
        tx = await chef.withdraw(pool.pid, amount);
      } else if (type === "harvest") {
        setStatus(`Đang thu hoạch FARM từ Pool #${pool.pid}...`);
        tx = await chef.harvest(pool.pid);
      } else if (type === "emergency") {
        setStatus(`Đang thực hiện Emergency Withdraw Pool #${pool.pid}...`);
        tx = await chef.emergencyWithdraw(pool.pid);
      }

      await tx.wait();
      setStatus("Giao dịch thành công!");
      if (onSuccess) onSuccess();
      await loadFarmData(account);
    } catch (err) {
      setStatus("");
      setError(err.shortMessage || err.message || "Giao dịch thất bại.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container">
      <header className="topbar">
        <div>
          <h1>FARM Yield Farming</h1>
          <p className="subtitle">
            Stake LP token để nhận phần thưởng FARM theo giây (MasterChef)
          </p>
        </div>

        <div className="wallet-bar">
          {account && (
            <>
              <div className="metric-pill">
                <span>Tốc độ:</span>
                <strong>{formatToken(rewardPerSecond)} FARM/s</strong>
              </div>
              <div className="metric-pill">
                <span>Số dư FARM:</span>
                <strong>{formatToken(farmBalance)} FARM</strong>
              </div>
            </>
          )}
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !isDeployed}
            onClick={connectWallet}
          >
            {account ? shortAddress(account) : "Kết nối ví"}
          </button>
        </div>
      </header>

      {!isDeployed && (
        <div className="banner banner-warning">
          Chưa deploy – chạy <code>npm run deploy:local</code> (khi Hardhat node
          đang chạy) để sinh file <code>frontend/src/contracts.json</code>.
        </div>
      )}

      {status && <div className="banner banner-info">{status}</div>}
      {error && <div className="banner banner-error">{error}</div>}

      {isDeployed && !account && (
        <div className="empty-state">
          Nhấn <strong>Kết nối ví</strong> để xem các pool farming và bắt đầu
          stake LP token.
        </div>
      )}

      {isDeployed && account && (
        <main className="pools-grid">
          {pools.map((pool) => (
            <PoolCard
              key={pool.pid}
              pool={pool}
              busy={busy}
              onAction={handleAction}
            />
          ))}
        </main>
      )}
    </div>
  );
}
