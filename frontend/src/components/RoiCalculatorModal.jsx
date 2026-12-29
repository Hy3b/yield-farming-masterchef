import { useEffect, useState } from "react";
import { PAIR_DESCRIPTIONS } from "../utils/format";
import { calcRoi, formatPercent, formatUsd } from "../utils/mockOracle";
import { PairIcon } from "./TokenIcons";

const TIMEFRAMES = [
  { days: 1, label: "1D" },
  { days: 7, label: "7D" },
  { days: 30, label: "30D" },
  { days: 365, label: "1Y" },
];

export default function RoiCalculatorModal({ pool, metrics, onClose }) {
  const [usdInput, setUsdInput] = useState("1000");
  const [days, setDays] = useState(30);
  const [compoundDaily, setCompoundDaily] = useState(true);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const principal = Math.max(0, Number(usdInput) || 0);
  const res = calcRoi({
    principalUsd: principal,
    apr: metrics.apr,
    days,
    compoundDaily,
  });

  const lpEstimate = metrics.lpPrice > 0 ? principal / metrics.lpPrice : 0;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Tính ROI cho ${pool.symbol}`}
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="pool-identity">
            <PairIcon symbol={pool.symbol} size="sm" />
            <div>
              <h3>ROI Calculator · {pool.symbol}</h3>
              <div className="allowance-note">
                {PAIR_DESCRIPTIONS[pool.symbol] || "ERC-20 LP"} · APR{" "}
                {formatPercent(metrics.apr)}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="banner-dismiss"
            onClick={onClose}
            aria-label="Đóng cửa sổ"
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          <div className="input-block">
            <label className="allowance-note" htmlFor="roi-usd-input">
              Số vốn stake giả lập (Simulated USD)
            </label>
            <div className="input-row">
              <input
                id="roi-usd-input"
                type="number"
                min="0"
                step="any"
                value={usdInput}
                onChange={(e) => setUsdInput(e.target.value)}
                placeholder="1000"
              />
            </div>
            <div className="preset-chips">
              {[100, 500, 1000, 5000].map((val) => (
                <button
                  key={val}
                  type="button"
                  className="chip-btn"
                  onClick={() => setUsdInput(String(val))}
                >
                  ${val.toLocaleString("en-US")}
                </button>
              ))}
              {metrics.userStakedUsd > 0 && (
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => setUsdInput(metrics.userStakedUsd.toFixed(2))}
                >
                  Đang stake
                </button>
              )}
            </div>
            <div className="allowance-note">
              ≈ {lpEstimate.toFixed(2)} {pool.symbol} (giá mô phỏng{" "}
              {formatUsd(metrics.lpPrice)}/{pool.symbol})
            </div>
          </div>

          <div>
            <div className="allowance-note" style={{ marginBottom: 6 }}>
              Thời gian nắm giữ
            </div>
            <div className="segmented" style={{ width: "100%", justifyContent: "space-between" }}>
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf.days}
                  type="button"
                  className={`seg-btn ${days === tf.days ? "active" : ""}`}
                  style={{ flex: 1 }}
                  onClick={() => setDays(tf.days)}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          </div>

          <label className="toggle-row">
            <span>Tái đầu tư lãi kép mỗi ngày (APY)</span>
            <input
              type="checkbox"
              checked={compoundDaily}
              onChange={(e) => setCompoundDaily(e.target.checked)}
            />
          </label>

          <div className="roi-result-box">
            <div className="pending-label">
              Lợi nhuận ước tính ({days} ngày ·{" "}
              {compoundDaily ? "Lãi kép" : "Lãi đơn"})
            </div>
            <div className="roi-result-main">
              {formatUsd(res.usdEarned)}{" "}
              <small style={{ fontSize: "0.86rem", color: "var(--text-secondary)" }}>
                (+{formatPercent(res.roiPct)})
              </small>
            </div>
            <div className="roi-result-sub">
              ≈{" "}
              {res.farmEarned.toLocaleString("en-US", {
                maximumFractionDigits: 2,
              })}{" "}
              FARM (giá mô phỏng {formatUsd(metrics.farmPrice)}/FARM)
            </div>
          </div>

          <div className="allowance-note" style={{ lineHeight: 1.45 }}>
            Lưu ý: Giá USD dùng <strong>Demo Oracle (Simulated USD)</strong> để
            minh họa công thức tính TVL/APR/APY trên mạng local. Trên thực tế,
            lợi suất thay đổi theo TVL pool và giá token.
          </div>
        </div>
      </div>
    </div>
  );
}
