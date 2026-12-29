import { calcPct, formatCompactSupply, formatToken } from "../utils/format";
import { DEMO_PRICES_USD, bigIntToFloat, formatUsd } from "../utils/mockOracle";

export default function OverviewStrip({
  rewardPerSecond,
  rewardSupply,
  rewardCap,
  totalAllocPoint,
  farmBalance,
  poolItems,
  account,
  busy,
  onHarvestAll,
}) {
  const supplyPct = calcPct(rewardSupply, rewardCap);
  const totalPending = poolItems.reduce(
    (acc, item) => acc + (item.pool.pending || 0n),
    0n
  );
  const totalPendingUsd = poolItems.reduce(
    (acc, item) => acc + item.metrics.pendingUsd,
    0
  );
  const totalTvlUsd = poolItems.reduce(
    (acc, item) => acc + item.metrics.tvlUsd,
    0
  );
  const claimablePools = poolItems.filter((item) => item.pool.pending > 0n);

  return (
    <section className="overview-section" aria-label="Tổng quan MasterChef Farms">
      <div className="farm-hero-banner">
        <div className="farm-hero-copy">
          <p className="eyebrow">
            MASTERCHEF YIELD FARMS
            <span className="oracle-badge" title="Giá USD dùng Demo Oracle nội bộ trên mạng local #31337">
              Simulated USD
            </span>
          </p>
          <h2>Gieo LP, gặt FARM mỗi giây.</h2>
          <p>
            Phân phối phần thưởng tự động theo <code>allocPoint</code> và tỷ lệ
            stake thực tế on-chain. Giá mô phỏng hiện tại: FARM{" "}
            <strong>{formatUsd(DEMO_PRICES_USD.FARM)}</strong>.
          </p>
        </div>

        <div className="farm-hero-harvest-box">
          <div>
            <div className="harvest-box-label">
              {account ? "Chờ thu hoạch (Tất cả Pool)" : "Tổng TVL (Mô phỏng)"}
            </div>
            <div className="harvest-box-value">
              {account
                ? `${formatToken(totalPending, 4)} FARM`
                : formatUsd(totalTvlUsd, { compact: true })}
            </div>
            <div className="harvest-box-usd">
              {account
                ? `≈ ${formatUsd(totalPendingUsd)} · ${claimablePools.length} pool có thưởng`
                : `${poolItems.length} pool đang mở stake`}
            </div>
          </div>
          {account && (
            <button
              type="button"
              className="btn btn-emerald"
              disabled={busy || claimablePools.length === 0}
              onClick={onHarvestAll}
            >
              Harvest All
            </button>
          )}
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Tổng TVL (Pools)</span>
            <span className="mono">SIM USD</span>
          </div>
          <div className="kpi-value amber">
            {formatUsd(totalTvlUsd, { compact: true })}
          </div>
          <div className="kpi-sub">
            {poolItems.length} pool · {totalAllocPoint.toString()} tổng Alloc
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Tốc độ phát thải</span>
            <span className="mono">EMISSION</span>
          </div>
          <div className="kpi-value">
            {formatToken(rewardPerSecond, 4)}{" "}
            <small style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
              FARM/s
            </small>
          </div>
          <div className="kpi-sub">
            ≈ {formatToken(rewardPerSecond * 86400n, 0)} FARM/ngày
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Đã Mint / Trần cung</span>
            <span className="mono">CAPPED</span>
          </div>
          <div className="kpi-value">
            {formatToken(rewardSupply, 2)}
            <small style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
              {" "}/ {formatCompactSupply(rewardCap)}
            </small>
          </div>
          <div className="supply-track">
            <div
              className="supply-fill"
              style={{
                width: `${Math.min(100, Math.max(supplyPct, rewardSupply > 0n ? 2 : 0))}%`,
              }}
            />
          </div>
          <div className="kpi-sub">{supplyPct.toFixed(5)}% giới hạn tối đa</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{account ? "Số dư FARM ví" : "Thưởng mỗi năm"}</span>
            <span className="mono">{account ? "WALLET" : "YEARLY"}</span>
          </div>
          <div className="kpi-value emerald">
            {account ? (
              <>
                {formatToken(farmBalance, 4)}{" "}
                <small style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                  FARM
                </small>
              </>
            ) : (
              formatCompactSupply(rewardPerSecond * 31536000n)
            )}
          </div>
          <div className="kpi-sub">
            {account
              ? `≈ ${formatUsd(
                  bigIntToFloat(farmBalance) * DEMO_PRICES_USD.FARM
                )} (Simulated)`
              : "FARM phát thải ước tính / năm"}
          </div>
        </div>
      </div>

      {poolItems.length > 0 && (
        <div className="alloc-strip">
          <div className="alloc-strip-head">
            <h3 className="panel-heading">Phân bổ phần thưởng theo AllocPoint</h3>
            <span className="allowance-note">
              Tổng: {totalAllocPoint.toString()} pts · 100% on-chain
            </span>
          </div>
          <div className="alloc-bar" role="img" aria-label="Biểu đồ phân bổ phần thưởng">
            {poolItems.map(({ pool, metrics }, idx) => {
              if (metrics.allocPct <= 0) return null;
              return (
                <div
                  key={pool.pid}
                  className={`alloc-segment alloc-seg-${idx % 3}`}
                  style={{ width: `${metrics.allocPct}%` }}
                  title={`Pool #${pool.pid} (${pool.symbol}): ${metrics.allocPct.toFixed(1)}%`}
                >
                  {metrics.allocPct >= 18
                    ? `${pool.symbol} · ${metrics.allocPct.toFixed(1)}%`
                    : ""}
                </div>
              );
            })}
          </div>
          <div className="alloc-legend">
            {poolItems.map(({ pool, metrics }, idx) => {
              const colors = [
                "var(--accent-amber-bright)",
                "var(--accent-emerald)",
                "var(--accent-steel)",
              ];
              return (
                <span key={pool.pid} className="alloc-legend-item">
                  <span
                    className="alloc-swatch"
                    style={{ background: colors[idx % 3] }}
                  />
                  Pool #{pool.pid} <strong>{pool.symbol}</strong> (
                  {metrics.multiplier.toFixed(metrics.multiplier % 1 ? 1 : 0)}x ·{" "}
                  {metrics.allocPct.toFixed(1)}% ·{" "}
                  {formatToken(metrics.poolRatePerSec, 4)} FARM/s)
                </span>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
