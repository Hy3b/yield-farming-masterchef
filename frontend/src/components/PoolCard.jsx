import { useState } from "react";
import { ethers } from "ethers";
import {
  PAIR_DESCRIPTIONS,
  calcPct,
  formatTimestamp,
  formatToken,
  parseInput,
} from "../utils/format";

export default function PoolCard({
  pool,
  totalAllocPoint,
  rewardPerSecond,
  busy,
  onAction,
}) {
  const [amountInput, setAmountInput] = useState("");
  const [showFormula, setShowFormula] = useState(false);

  const parsedAmount = parseInput(amountInput);
  const invalidAmount = parsedAmount === null || parsedAmount === 0n;
  const needsApprove =
    parsedAmount !== null && parsedAmount > 0n && pool.allowance < parsedAmount;
  const canDeposit = !busy && !invalidAmount && !needsApprove;
  const canWithdraw =
    !busy && !invalidAmount && parsedAmount <= pool.userStaked;

  const allocPct = calcPct(pool.allocPoint, totalAllocPoint);
  const poolRate =
    totalAllocPoint > 0n
      ? (rewardPerSecond * pool.allocPoint) / totalAllocPoint
      : 0n;
  const userSharePct = calcPct(pool.userStaked, pool.totalStaked);
  const estUserRate =
    pool.totalStaked > 0n
      ? (poolRate * pool.userStaked) / pool.totalStaked
      : 0n;

  const step1Done =
    (parsedAmount !== null && parsedAmount > 0n && !needsApprove) ||
    pool.userStaked > 0n;
  const step2Done = pool.userStaked > 0n;
  const step3Ready = pool.pending > 0n;

  const setFractionOfBalance = (num, den) => {
    const val = (pool.lpBalance * BigInt(num)) / BigInt(den);
    setAmountInput(val > 0n ? ethers.formatUnits(val, 18) : "");
  };

  return (
    <article className={`pool-card pool-${pool.pid % 3}`}>
      <div className="pool-header">
        <div>
          <div className="pool-meta-row">
            <span className="pool-pid">POOL #{pool.pid}</span>
            <span className="pool-pair-tag">
              {PAIR_DESCRIPTIONS[pool.symbol] || "ERC-20 LP"}
            </span>
          </div>
          <h2>{pool.symbol}</h2>
        </div>

        <div className="pool-rate-box">
          <span>
            {pool.allocPoint.toString()} Alloc · {allocPct.toFixed(1)}%
          </span>
          <strong>{formatToken(poolRate, 4)} FARM/s</strong>
        </div>
      </div>

      <div className={`pending-hero ${pool.pending > 0n ? "earning" : ""}`}>
        <div>
          <div className="pending-label">
            Phần thưởng đang chờ (chưa rút về ví)
          </div>
          <div className="pending-value">
            {formatToken(pool.pending, 6)}
            <small>FARM</small>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-emerald"
          disabled={busy || pool.pending === 0n}
          onClick={() => onAction("harvest", pool)}
        >
          Harvest
        </button>
      </div>

      <div className="pool-stats-grid">
        <div className="mini-stat">
          <span>Tổng đã stake</span>
          <strong>{formatToken(pool.totalStaked, 2)}</strong>
        </div>
        <div className="mini-stat">
          <span>Bạn đã stake</span>
          <strong>{formatToken(pool.userStaked, 2)}</strong>
        </div>
        <div className="mini-stat">
          <span>Số dư ví ({pool.symbol})</span>
          <strong>{formatToken(pool.lpBalance, 2)}</strong>
        </div>
      </div>

      <div className="share-row">
        <div className="share-label-row">
          <span>
            Tỷ lệ sở hữu của bạn trong pool{" "}
            {estUserRate > 0n && (
              <span className="mono" style={{ color: "var(--accent-emerald)" }}>
                (~{formatToken(estUserRate, 4)} FARM/s)
              </span>
            )}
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

      <div className="stepper" aria-label="Quy trình stake">
        <div className={`step-pill ${step1Done ? "done" : needsApprove ? "current" : ""}`}>
          <span className="step-num">{step1Done ? "✓" : "1"}</span>
          <span>Approve</span>
        </div>
        <div className={`step-pill ${step2Done ? "done" : step1Done ? "current" : ""}`}>
          <span className="step-num">{step2Done ? "✓" : "2"}</span>
          <span>Deposit</span>
        </div>
        <div className={`step-pill ${step3Ready ? "current" : ""}`}>
          <span className="step-num">3</span>
          <span>Harvest</span>
        </div>
      </div>

      <div className="input-block">
        <div className="input-row">
          <input
            type="text"
            inputMode="decimal"
            placeholder={`Nhập số lượng ${pool.symbol} (vd: 100)`}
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
            onAction("deposit", pool, parsedAmount, () => setAmountInput(""))
          }
          title={needsApprove ? "Cần Approve trước khi Deposit" : ""}
        >
          {needsApprove ? "2. Deposit" : "Deposit (Stake)"}
        </button>

        <button
          type="button"
          className="btn btn-surface"
          disabled={!canWithdraw}
          onClick={() =>
            onAction("withdraw", pool, parsedAmount, () => setAmountInput(""))
          }
          title="Rút LP gốc và tự động thu hoạch FARM đang chờ"
        >
          Withdraw
        </button>
      </div>

      <div className="card-footer">
        <button
          type="button"
          className={`btn btn-ghost btn-sm ${showFormula ? "active" : ""}`}
          onClick={() => setShowFormula((v) => !v)}
        >
          {showFormula ? "Ẩn công thức on-chain" : "Xem công thức on-chain"}
        </button>

        <button
          type="button"
          className="btn btn-danger-outline btn-sm"
          disabled={busy || pool.userStaked === 0n}
          onClick={() => onAction("emergency", pool)}
          title="Rút khẩn cấp toàn bộ LP gốc, chấp nhận bỏ toàn bộ FARM đang chờ"
        >
          Emergency Withdraw
        </button>
      </div>

      {showFormula && (
        <div className="formula-drawer">
          <div className="formula-eq">
            pending = (user.amount × accRewardPerShare) / 1e12 − user.rewardDebt
          </div>
          <div className="formula-kv">
            <span>user.amount</span>
            <strong>{formatToken(pool.userStaked, 4)} {pool.symbol}</strong>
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
            <span>rewardPending (on-chain view)</span>
            <strong style={{ color: "var(--accent-emerald)" }}>
              {formatToken(pool.pending, 6)} FARM
            </strong>
          </div>
        </div>
      )}
    </article>
  );
}
