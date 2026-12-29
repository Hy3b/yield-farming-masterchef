import { useState } from "react";
import { ethers } from "ethers";
import {
  PAIR_DESCRIPTIONS,
  calcPct,
  formatTimestamp,
  formatToken,
  parseInput,
} from "../utils/format";
import { formatPercent, formatUsd } from "../utils/mockOracle";
import { PairIcon } from "./TokenIcons";

export default function PoolCard({
  pool,
  metrics,
  connected,
  busy,
  onAction,
  onOpenRoi,
  onConnectPrompt,
}) {
  const [amountInput, setAmountInput] = useState("");
  const [showFormula, setShowFormula] = useState(false);

  const parsedAmount = parseInput(amountInput);
  const invalidAmount = parsedAmount === null || parsedAmount === 0n;
  const insufficientBalance =
    connected && parsedAmount !== null && parsedAmount > pool.lpBalance;
  const needsApprove =
    connected &&
    parsedAmount !== null &&
    parsedAmount > 0n &&
    pool.allowance < parsedAmount;
  const canDeposit =
    connected && !busy && !invalidAmount && !needsApprove && !insufficientBalance;
  const canWithdraw =
    connected && !busy && !invalidAmount && parsedAmount <= pool.userStaked;

  const userSharePct = calcPct(pool.userStaked, pool.totalStaked);
  const estUserRate =
    pool.totalStaked > 0n
      ? (metrics.poolRatePerSec * pool.userStaked) / pool.totalStaked
      : 0n;

  const setFractionOfBalance = (num, den) => {
    const val = (pool.lpBalance * BigInt(num)) / BigInt(den);
    setAmountInput(val > 0n ? ethers.formatUnits(val, 18) : "");
  };

  const multLabel = `${metrics.multiplier.toFixed(
    metrics.multiplier % 1 ? 1 : 0
  )}x`;

  return (
    <article className={`pool-card pool-${pool.pid % 3}`}>
      <div className="pool-header">
        <div className="pool-identity">
          <PairIcon symbol={pool.symbol} size="md" />
          <div>
            <div className="pool-meta-row">
              <span className="pool-pid">POOL #{pool.pid}</span>
              <span className="multiplier-badge" title={`${pool.allocPoint.toString()} AllocPoint`}>
                {multLabel}
              </span>
            </div>
            <h2>{PAIR_DESCRIPTIONS[pool.symbol] || pool.symbol}</h2>
            <div className="pool-sub-pair">
              {pool.symbol} · {formatToken(metrics.poolRatePerSec, 3)} FARM/s
            </div>
          </div>
        </div>

        <button
          type="button"
          className="apr-box"
          onClick={() => onOpenRoi(pool, metrics)}
          title="Nhấn để mở máy tính ROI (Simulated USD)"
        >
          <span className="apr-box-label">APR · Tính ROI</span>
          <span className="apr-box-val">{formatPercent(metrics.apr)}</span>
          <span className="apr-box-apy">
            APY ~{formatPercent(metrics.apy, 1)}
          </span>
        </button>
      </div>

      <div className={`pending-hero ${pool.pending > 0n ? "earning" : ""}`}>
        <div>
          <div className="pending-label">FARM đang chờ thu hoạch</div>
          <div className="pending-value">
            {formatToken(pool.pending, 6)}
            <small>FARM</small>
          </div>
          <div className="pending-usd">
            ≈ {formatUsd(metrics.pendingUsd)} (Simulated)
          </div>
        </div>
        <button
          type="button"
          className="btn btn-emerald"
          disabled={!connected || busy || pool.pending === 0n}
          onClick={() => onAction("harvest", pool)}
        >
          Harvest
        </button>
      </div>

      <div className="pool-stats-grid">
        <div className="mini-stat">
          <span>TVL Pool (sim)</span>
          <strong>{formatUsd(metrics.tvlUsd, { compact: true })}</strong>
          <small>{formatToken(pool.totalStaked, 2)} LP</small>
        </div>
        <div className="mini-stat">
          <span>Bạn đã stake</span>
          <strong>{formatToken(pool.userStaked, 2)}</strong>
          <small>{formatUsd(metrics.userStakedUsd)}</small>
        </div>
        <div className="mini-stat">
          <span>Số dư ví</span>
          <strong>{formatToken(pool.lpBalance, 2)}</strong>
          <small>{pool.symbol}</small>
        </div>
      </div>

      {pool.userStaked > 0n && (
        <div className="share-row">
          <div className="share-label-row">
            <span>
              Tỷ trọng của bạn{" "}
              <span className="mono" style={{ color: "var(--accent-emerald)" }}>
                (~{formatToken(estUserRate, 4)} FARM/s)
              </span>
            </span>
            <strong>{userSharePct.toFixed(2)}%</strong>
          </div>
          <div className="share-track">
            <div
              className="share-fill"
              style={{ width: `${Math.min(100, userSharePct)}%` }}
            />
          </div>
        </div>
      )}

      {!connected ? (
        <div className="primary-actions single">
          <button
            type="button"
            className="btn btn-amber"
            disabled={busy}
            onClick={onConnectPrompt}
          >
            Kết nối ví để Stake {pool.symbol}
          </button>
        </div>
      ) : (
        <>
          <div className="input-block">
            <div className="input-row">
              <input
                type="text"
                inputMode="decimal"
                placeholder={`Nhập số ${pool.symbol} (vd: 100)`}
                value={amountInput}
                disabled={busy}
                onChange={(e) => setAmountInput(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-surface"
                disabled={busy}
                onClick={() => onAction("faucet", pool)}
                title="Mint thêm 100 LP giả lập vào ví"
              >
                +100 Faucet
              </button>
            </div>

            <div className="preset-row">
              <div className="preset-chips">
                <button
                  type="button"
                  className="chip-btn"
                  disabled={busy}
                  onClick={() => setAmountInput("100")}
                >
                  100 LP
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  disabled={busy || pool.lpBalance === 0n}
                  onClick={() => setFractionOfBalance(1, 4)}
                >
                  25%
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  disabled={busy || pool.lpBalance === 0n}
                  onClick={() => setFractionOfBalance(1, 2)}
                >
                  50%
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  disabled={busy || pool.lpBalance === 0n}
                  onClick={() => setFractionOfBalance(1, 1)}
                >
                  Max ví
                </button>
                {pool.userStaked > 0n && (
                  <button
                    type="button"
                    className="chip-btn"
                    disabled={busy}
                    onClick={() =>
                      setAmountInput(ethers.formatUnits(pool.userStaked, 18))
                    }
                  >
                    Max stake
                  </button>
                )}
              </div>
              <span className="allowance-note">
                Allowance: {formatToken(pool.allowance, 2)}
              </span>
            </div>

            {parsedAmount === null && (
              <p className="field-error">Số lượng nhập không hợp lệ.</p>
            )}
            {insufficientBalance && parsedAmount > pool.userStaked && (
              <p className="field-error">
                Số lượng vượt quá số dư ví ({formatToken(pool.lpBalance, 4)}{" "}
                {pool.symbol}).
              </p>
            )}
          </div>

          <div className={`primary-actions ${needsApprove ? "with-approve" : ""}`}>
            {needsApprove && (
              <button
                type="button"
                className="btn btn-amber"
                disabled={busy}
                onClick={() => onAction("approve", pool, parsedAmount)}
              >
                1. Approve
              </button>
            )}

            <button
              type="button"
              className="btn btn-amber"
              disabled={!canDeposit}
              onClick={() =>
                onAction("deposit", pool, parsedAmount, () =>
                  setAmountInput("")
                )
              }
              title={
                insufficientBalance
                  ? "Số dư LP trong ví không đủ"
                  : needsApprove
                  ? "Cần Approve trước khi Deposit"
                  : ""
              }
            >
              {needsApprove ? "2. Deposit" : "Deposit"}
            </button>

            <button
              type="button"
              className="btn btn-surface"
              disabled={!canWithdraw}
              onClick={() =>
                onAction("withdraw", pool, parsedAmount, () =>
                  setAmountInput("")
                )
              }
              title="Rút LP gốc và tự động thu hoạch FARM đang chờ"
            >
              Withdraw
            </button>
          </div>
        </>
      )}

      <div className="card-footer">
        <div className="footer-left-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onOpenRoi(pool, metrics)}
          >
            ROI Calc
          </button>
          <button
            type="button"
            className={`btn btn-ghost btn-sm ${showFormula ? "active" : ""}`}
            onClick={() => setShowFormula((v) => !v)}
          >
            {showFormula ? "Ẩn công thức" : "Công thức"}
          </button>
        </div>

        {connected && (
          <button
            type="button"
            className="btn btn-danger-outline btn-sm"
            disabled={busy || pool.userStaked === 0n}
            onClick={() => {
              if (
                window.confirm(
                  `Xác nhận Emergency Withdraw toàn bộ ${formatToken(
                    pool.userStaked,
                    4
                  )} ${pool.symbol} từ Pool #${pool.pid}?\n\nLưu ý: Bạn sẽ MẤT toàn bộ ${formatToken(
                    pool.pending,
                    6
                  )} FARM đang chờ thu hoạch.`
                )
              ) {
                onAction("emergency", pool);
              }
            }}
            title="Rút khẩn cấp toàn bộ LP gốc, chấp nhận bỏ toàn bộ FARM đang chờ"
          >
            Emergency Withdraw
          </button>
        )}
      </div>

      {showFormula && (
        <div className="formula-drawer">
          <div className="formula-eq">
            pending = (user.amount × accRewardPerShare) / 1e12 − user.rewardDebt
          </div>
          <div className="formula-kv">
            <span>user.amount</span>
            <strong>
              {formatToken(pool.userStaked, 4)} {pool.symbol}
            </strong>
          </div>
          <div className="formula-kv">
            <span>pool.accRewardPerShare (raw)</span>
            <strong>{pool.accRewardPerShare?.toString() || "0"}</strong>
          </div>
          <div className="formula-kv">
            <span>user.rewardDebt</span>
            <strong>{formatToken(pool.rewardDebt, 6)} FARM</strong>
          </div>
          <div className="formula-kv">
            <span>pool.lastRewardTime</span>
            <strong>{formatTimestamp(pool.lastRewardTime)}</strong>
          </div>
          <div className="formula-kv">
            <span>pendingReward (on-chain)</span>
            <strong style={{ color: "var(--accent-emerald)" }}>
              {formatToken(pool.pending, 6)} FARM
            </strong>
          </div>
        </div>
      )}
    </article>
  );
}
