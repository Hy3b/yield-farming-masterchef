import { formatToken, getAccountLabel, shortAddress } from "../utils/format";

const EVENT_META = {
  Deposit: { cls: "event-deposit", label: "Deposit" },
  Withdraw: { cls: "event-withdraw", label: "Withdraw" },
  Harvest: { cls: "event-harvest", label: "Harvest" },
  EmergencyWithdraw: { cls: "event-emergency", label: "Emergency" },
  PoolAdded: { cls: "event-admin", label: "PoolAdded" },
  PoolUpdated: { cls: "event-admin", label: "PoolUpdated" },
  RewardPerSecondUpdated: { cls: "event-admin", label: "RateUpdated" },
};

export default function ActivityFeed({ events, pools, onRefresh, busy }) {
  const getPoolSymbol = (pid) => {
    const p = pools.find((item) => item.pid === Number(pid));
    return p ? p.symbol : `Pool #${pid}`;
  };

  return (
    <div className="feed-card">
      <div className="feed-header">
        <div>
          <h2>Nhật ký Sự kiện On-Chain (Live)</h2>
          <p className="brand-subtitle">
            Mọi giao dịch Deposit, Harvest, Withdraw, Emergency và thay đổi cấu
            hình được đọc trực tiếp từ event log của MasterChef.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={busy}
          onClick={onRefresh}
        >
          Làm mới log
        </button>
      </div>

      {events.length === 0 ? (
        <div className="empty-feed">
          Chưa có giao dịch farming nào được ghi nhận trên blockchain local. Hãy
          quay lại tab <strong>Tổng quan & Farming</strong> và thử{" "}
          <strong>Approve → Deposit</strong> để xem event xuất hiện trực tiếp tại
          đây.
        </div>
      ) : (
        <div className="feed-table-wrap">
          <table className="feed-table">
            <thead>
              <tr>
                <th>Block</th>
                <th>Sự kiện</th>
                <th>Người thực hiện</th>
                <th>Chi tiết</th>
                <th>Tx Hash</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => {
                const meta = EVENT_META[ev.type] || {
                  cls: "event-admin",
                  label: ev.type,
                };
                let detail = "";
                if (ev.type === "Deposit" || ev.type === "Withdraw" || ev.type === "EmergencyWithdraw") {
                  detail = `${formatToken(ev.amount, 4)} ${getPoolSymbol(ev.pid)} (Pool #${ev.pid})`;
                } else if (ev.type === "Harvest") {
                  detail = `+${formatToken(ev.amount, 6)} FARM từ Pool #${ev.pid} (${getPoolSymbol(ev.pid)})`;
                } else if (ev.type === "PoolAdded") {
                  detail = `Thêm Pool #${ev.pid} (${ev.allocPoint} Alloc)`;
                } else if (ev.type === "PoolUpdated") {
                  detail = `Pool #${ev.pid} → ${ev.allocPoint} AllocPoint`;
                } else if (ev.type === "RewardPerSecondUpdated") {
                  detail = `${formatToken(ev.oldRate, 4)} → ${formatToken(ev.newRate, 4)} FARM/s`;
                }

                return (
                  <tr key={ev.id}>
                    <td className="mono">#{ev.blockNumber}</td>
                    <td>
                      <span className={`event-badge ${meta.cls}`}>
                        {meta.label}
                      </span>
                    </td>
                    <td>
                      <span className="mono">{ev.user ? getAccountLabel(ev.user) : "Owner"}</span>
                    </td>
                    <td className="mono">{detail}</td>
                    <td className="mono" style={{ color: "var(--text-muted)" }} title={ev.txHash}>
                      {shortAddress(ev.txHash)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
