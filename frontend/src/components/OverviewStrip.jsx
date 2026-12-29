import { calcPct, formatCompactSupply, formatToken } from "../utils/format";

export default function OverviewStrip({
  rewardPerSecond,
  rewardSupply,
  rewardCap,
  totalAllocPoint,
  blockNumber,
  farmBalance,
  pools,
  account,
}) {
  const supplyPct = calcPct(rewardSupply, rewardCap);
  const totalPending = pools.reduce((acc, p) => acc + (p.pending || 0n), 0n);

  return (
    <section className="overview-section" aria-label="Tổng quan hệ thống">
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Tốc độ phát thải</span>
            <span className="mono">GLOBAL</span>
          </div>
          <div className="kpi-value amber">
            {formatToken(rewardPerSecond, 4)} <small style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>FARM/s</small>
          </div>
          <div className="kpi-sub">
            ≈ {formatToken(rewardPerSecond * 60n, 2)} FARM/phút
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Tổng cung đã Mint</span>
            <span className="mono">CAP</span>
          </div>
          <div className="kpi-value">
            {formatToken(rewardSupply, 2)}
            <small style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
              {" "}/ {formatCompactSupply(rewardCap)}
            </small>
          </div>
          <div className="supply-track">
            <div
              className="supply-fill"
              style={{ width: `${Math.min(100, Math.max(supplyPct, rewardSupply > 0n ? 1.5 : 0))}%` }}
            />
          </div>
          <div className="kpi-sub">{supplyPct.toFixed(5)}% giới hạn tối đa</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{account ? "Số dư FARM ví" : "Tổng AllocPoint"}</span>
            <span className="mono">{account ? "WALLET" : "WEIGHT"}</span>
          </div>
          <div className="kpi-value emerald">
            {account ? formatToken(farmBalance, 4) : totalAllocPoint.toString()}
            {account && (
              <small style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}> FARM</small>
            )}
          </div>
          <div className="kpi-sub">
            {account
              ? `Đang chờ thu hoạch: ${formatToken(totalPending, 4)} FARM`
              : `${pools.length} pool đang hoạt động`}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Block hiện tại</span>
            <span className="mono">3s/BLOCK</span>
          </div>
          <div className="kpi-value">#{blockNumber || "—"}</div>
          <div className="kpi-sub">
            Tổng trọng số: {totalAllocPoint.toString()} AllocPoint
          </div>
        </div>
      </div>

      <div className="flow-alloc-panel">
        <div>
          <h3 className="panel-heading">Luồng hoạt động MasterChef (trực tiếp)</h3>
          <div className="mini-flow">
            <div className="flow-node">
              <div className="flow-node-title">1. Ví người dùng</div>
              <div className="flow-node-sub">Approve + Deposit LP</div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-node highlight">
              <div className="flow-node-title">2. MasterChef</div>
              <div className="flow-node-sub">{totalAllocPoint.toString()} Alloc · Chia tỷ lệ</div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-node">
              <div className="flow-node-title">3. Mint FARM</div>
              <div className="flow-node-sub">+{formatToken(rewardPerSecond, 2)} FARM mỗi giây</div>
            </div>
          </div>
        </div>

        <div>
          <h3 className="panel-heading">Tỷ lệ phân bổ phần thưởng giữa các Pool</h3>
          <div className="alloc-bar" role="img" aria-label="Biểu đồ tỷ lệ phân bổ thưởng">
            {pools.map((pool, idx) => {
              const pct = calcPct(pool.allocPoint, totalAllocPoint);
              if (pct <= 0) return null;
              return (
                <div
                  key={pool.pid}
                  className={`alloc-segment alloc-seg-${idx % 3}`}
                  style={{ width: `${pct}%` }}
                  title={`Pool #${pool.pid} (${pool.symbol}): ${pct.toFixed(1)}%`}
                >
                  {pct >= 18 ? `${pool.symbol} ${pct.toFixed(1)}%` : ""}
                </div>
              );
            })}
          </div>
          <div className="alloc-legend">
            {pools.map((pool, idx) => {
              const pct = calcPct(pool.allocPoint, totalAllocPoint);
              const poolRate =
                totalAllocPoint > 0n
                  ? (rewardPerSecond * pool.allocPoint) / totalAllocPoint
                  : 0n;
              const colors = [
                "var(--accent-amber)",
                "var(--accent-emerald)",
                "var(--accent-steel)",
              ];
              return (
                <span key={pool.pid} className="alloc-legend-item">
                  <span
                    className="alloc-swatch"
                    style={{ background: colors[idx % 3] }}
                  />
                  Pool #{pool.pid} <strong>{pool.symbol}</strong> ({pool.allocPoint.toString()}{" "}
                  Alloc · {pct.toFixed(1)}% · {formatToken(poolRate, 3)} FARM/s)
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
