import { useEffect, useState } from "react";
import { ethers } from "ethers";
import {
  formatToken,
  getAccountLabel,
  parseInput,
  shortAddress,
} from "../utils/format";

export default function AdminPanel({
  account,
  masterChefOwner,
  rewardTokenOwner,
  rewardPerSecond,
  pools,
  busy,
  onAdminAction,
  allowLocalWallet,
  onSwitchDemoAccount,
}) {
  const [rateInput, setRateInput] = useState("");
  const [allocDrafts, setAllocDrafts] = useState({});

  useEffect(() => {
    setRateInput(ethers.formatUnits(rewardPerSecond, 18));
  }, [rewardPerSecond]);

  useEffect(() => {
    const next = {};
    for (const p of pools) {
      next[p.pid] = p.allocPoint.toString();
    }
    setAllocDrafts(next);
  }, [pools]);

  const isOwner =
    Boolean(account && masterChefOwner) &&
    account.toLowerCase() === masterChefOwner.toLowerCase();

  const parsedRate = parseInput(rateInput);

  return (
    <div>
      <div className={`owner-banner ${isOwner ? "is-owner" : "not-owner"}`}>
        <div>
          <strong style={{ display: "block", marginBottom: 4 }}>
            {isOwner
              ? "✓ Bạn đang đăng nhập với quyền Owner (Admin #0)"
              : "Chỉ tài khoản Owner mới có quyền chỉnh sửa tham số"}
          </strong>
          <span style={{ fontSize: "0.84rem", color: "var(--text-secondary)" }}>
            MasterChef Owner:{" "}
            <code style={{ color: "var(--text-primary)" }}>
              {getAccountLabel(masterChefOwner)} ({shortAddress(masterChefOwner)})
            </code>{" "}
            · RewardToken Owner:{" "}
            <code style={{ color: "var(--accent-emerald)" }}>
              MasterChef ({shortAddress(rewardTokenOwner)})
            </code>
          </span>
        </div>

        {!isOwner && allowLocalWallet && (
          <button
            type="button"
            className="btn btn-amber btn-sm"
            disabled={busy}
            onClick={() => onSwitchDemoAccount(0)}
          >
            Chuyển sang Admin #0
          </button>
        )}
      </div>

      <div className="admin-grid">
        <div className="admin-card">
          <h3>Điều chỉnh tốc độ phát thải (rewardPerSecond)</h3>
          <p>
            Thay đổi số token <code>FARM</code> hệ thống in ra mỗi giây. Hợp đồng
            tự gọi <code>massUpdatePools()</code> để chốt thưởng cũ trước khi áp
            dụng tốc độ mới.
          </p>
          <div className="input-row">
            <input
              type="text"
              inputMode="decimal"
              value={rateInput}
              disabled={busy || !isOwner}
              onChange={(e) => setRateInput(e.target.value)}
              placeholder="Ví dụ: 2"
            />
            <button
              type="button"
              className="btn btn-amber"
              disabled={busy || !isOwner || parsedRate === null || parsedRate === 0n}
              onClick={() => onAdminAction("updateRate", { rate: parsedRate })}
            >
              Cập nhật tốc độ
            </button>
          </div>
          <div className="preset-chips">
            {["0.5", "1", "2", "5"].map((val) => (
              <button
                key={val}
                type="button"
                className="chip-btn"
                disabled={busy || !isOwner}
                onClick={() => setRateInput(val)}
              >
                {val} FARM/s
              </button>
            ))}
          </div>
          <div className="allowance-note">
            Đang chạy: {formatToken(rewardPerSecond, 4)} FARM/s
          </div>
        </div>

        <div className="admin-card">
          <h3>Điều chỉnh trọng số Pool (allocPoint)</h3>
          <p>
            Thay đổi tỷ trọng chia thưởng giữa <code>LP1</code> và{" "}
            <code>LP2</code> trực tiếp trên sân khấu. Chuyển về tab{" "}
            <strong>Tổng quan & Farming</strong> để thấy thanh tỷ lệ thay đổi tức
            thì.
          </p>
          {pools.map((pool) => {
            const draft = allocDrafts[pool.pid] ?? pool.allocPoint.toString();
            const isValid = /^\d+$/.test(draft.trim());
            return (
              <div key={pool.pid} className="pool-alloc-edit-row">
                <div className="label">
                  Pool #{pool.pid} · {pool.symbol}
                  <small>Hiện tại: {pool.allocPoint.toString()}</small>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  className="admin-input"
                  value={draft}
                  disabled={busy || !isOwner}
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
                  disabled={busy || !isOwner || !isValid}
                  onClick={() =>
                    onAdminAction("updateAlloc", {
                      pid: pool.pid,
                      allocPoint: BigInt(draft.trim()),
                    })
                  }
                >
                  Lưu
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
