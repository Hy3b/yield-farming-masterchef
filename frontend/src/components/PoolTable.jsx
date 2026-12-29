import { useState } from "react";
import { ethers } from "ethers";
import {
  PAIR_DESCRIPTIONS,
  formatTimestamp,
  formatToken,
  parseInput,
} from "../utils/format";
import { formatPercent, formatUsd } from "../utils/mockOracle";
import { PairIcon } from "./TokenIcons";

function ExpandedRow({ pool, metrics, connected, busy, onAction, onOpenRoi, onConnectPrompt }) {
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

  const setFractionOfBalance = (num, den) => {
    const val = (pool.lpBalance * BigInt(num)) / BigInt(den);
    setAmountInput(val > 0n ? ethers.formatUnits(val, 18) : "");
  };

  return (
    <div className="farm-row-expand">
      <div className="expand-panel">
        <div className="pending-hero" style={{ padding: "11px 14px" }}>
          <div>
            <div className="pending-label">FARM đang chờ</div>
            <div className="pending-value" style={{ fontSize: "1.28rem" }}>
              {formatToken(pool.pending, 6)}
              <small>FARM</small>
            </div>
            <div className="pending-usd">{formatUsd(metrics.pendingUsd)}</div>
          </div>
          <button
            type="button"
            className="btn btn-emerald btn-sm"
            disabled={!connected || busy || pool.pending === 0n}
            onClick={() => onAction("harvest", pool)}
          >
            Harvest
          </button>
        </div>

        <div className="footer-left-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onOpenRoi(pool, metrics)}
          >
            Tính ROI
          </button>
          <button
            type="button"
            className={`btn btn-ghost btn-sm ${showFormula ? "active" : ""}`}
            onClick={() => setShowFormula((v) => !v)}
          >
            {showFormula ? "Ẩn công thức" : "Công thức"}
          </button>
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
            >
              Emergency
            </button>
          )}
        </div>

        {showFormula && (
          <div className="formula-drawer">
            <div className="formula-eq">
              pending = (user.amount × accRewardPerShare) / 1e12 − user.rewardDebt
            </div>
            <div className="formula-kv">
              <span>accRewardPerShare</span>
              <strong>{pool.accRewardPerShare?.toString() || "0"}</strong>
            </div>
            <div className="formula-kv">
              <span>rewardDebt</span>
              <strong>{formatToken(pool.rewardDebt, 6)} FARM</strong>
            </div>
            <div className="formula-kv">
              <span>lastRewardTime</span>
              <strong>{formatTimestamp(pool.lastRewardTime)}</strong>
            </div>
          </div>
        )}
      </div>

      <div className="expand-panel">
        {!connected ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="allowance-note">
              Kết nối ví để stake {pool.symbol}, nhận faucet test và harvest{" "}
              <strong>{formatToken(metrics.poolRatePerSec, 4)} FARM/s</strong> từ
              pool này.
            </div>
            <button
              type="button"
              className="btn btn-amber"
              disabled={busy}
              onClick={onConnectPrompt}
            >
              Kết nối ví để Stake
            </button>
          </div>
        ) : (
          <>
            <div className="input-row">
              <input
                type="text"
                inputMode="decimal"
                placeholder={`Số lượng ${pool.symbol}`}
                value={amountInput}
                disabled={busy}
                onChange={(e) => setAmountInput(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-surface btn-sm"
                disabled={busy}
                onClick={() => onAction("faucet", pool)}
              >
                +100 LP
              </button>
            </div>
            <div className="preset-row">
              <div className="preset-chips">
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
                  Max ví ({formatToken(pool.lpBalance, 1)})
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
                Allow: {formatToken(pool.allowance, 1)}
              </span>
            </div>
            <div className={`primary-actions ${needsApprove ? "with-approve" : ""}`}>
              {needsApprove && (
                <button
                  type="button"
                  className="btn btn-amber btn-sm"
                  disabled={busy}
                  onClick={() => onAction("approve", pool, parsedAmount)}
                >
                  Approve
                </button>
              )}
              <button
                type="button"
                className="btn btn-amber btn-sm"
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
                Deposit
              </button>
              <button
                type="button"
                className="btn btn-surface btn-sm"
                disabled={!canWithdraw}
                onClick={() =>
                  onAction("withdraw", pool, parsedAmount, () =>
                    setAmountInput("")
                  )
                }
              >
                Withdraw
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function PoolTable({
  items,
  connected,
  busy,
  onAction,
  onOpenRoi,
  onConnectPrompt,
}) {
  const [expandedPid, setExpandedPid] = useState(
    items[0]?.pool?.pid ?? null
  );

  return (
    <div className="farms-table-card">
      {items.map(({ pool, metrics }) => {
        const isOpen = expandedPid === pool.pid;
        return (
          <div key={pool.pid} className="farm-row-group">
            <div
              className={`farm-row ${isOpen ? "expanded" : ""}`}
              onClick={() => setExpandedPid(isOpen ? null : pool.pid)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setExpandedPid(isOpen ? null : pool.pid);
                }
              }}
            >
              <div className="pool-identity">
                <PairIcon symbol={pool.symbol} size="sm" />
                <div>
                  <div className="pool-meta-row">
                    <strong>{PAIR_DESCRIPTIONS[pool.symbol] || pool.symbol}</strong>
                    <span className="pool-pid">#{pool.pid}</span>
                  </div>
                  <span className="allowance-note">
                    {pool.symbol} · {formatToken(metrics.poolRatePerSec, 4)} FARM/s
                  </span>
                </div>
              </div>

              <div>
                <span className="farm-row-cell-label">Earned</span>
                <span
                  className={`farm-row-cell-val ${
                    pool.pending > 0n ? "emerald" : ""
                  }`}
                >
                  {formatToken(pool.pending, 4)}
                </span>
              </div>

              <div>
                <span className="farm-row-cell-label">APR (sim)</span>
                <span className="farm-row-cell-val amber">
                  {formatPercent(metrics.apr)}
                </span>
              </div>

              <div className="farm-row-hide-md">
                <span className="farm-row-cell-label">Liquidity (TVL)</span>
                <span className="farm-row-cell-val">
                  {formatUsd(metrics.tvlUsd, { compact: true })}
                </span>
              </div>

              <div className="farm-row-hide-md">
                <span className="farm-row-cell-label">Multiplier</span>
                <span className="multiplier-badge">
                  {metrics.multiplier.toFixed(metrics.multiplier % 1 ? 1 : 0)}x
                </span>
              </div>

              <div className="farm-row-hide-sm">
                <span className="farm-row-cell-label">Đã stake</span>
                <span className="farm-row-cell-val">
                  {formatToken(pool.userStaked, 2)}
                </span>
              </div>

              <div className="allowance-note" style={{ fontWeight: 700 }}>
                {isOpen ? "Ẩn ▲" : "Mở ▼"}
              </div>
            </div>

            {isOpen && (
              <ExpandedRow
                pool={pool}
                metrics={metrics}
                connected={connected}
                busy={busy}
                onAction={onAction}
                onOpenRoi={onOpenRoi}
                onConnectPrompt={onConnectPrompt}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
