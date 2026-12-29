import { useMemo, useState } from "react";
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

const FILTER_OPTIONS = [
  { id: "all", label: "Tất cả" },
  { id: "mine", label: "Ví của tôi" },
  { id: "Deposit", label: "Deposit" },
  { id: "Harvest", label: "Harvest" },
  { id: "Withdraw", label: "Withdraw" },
  { id: "EmergencyWithdraw", label: "Emergency" },
  { id: "admin", label: "Quản trị" },
];

export default function ActivityFeed({
  events,
  pools,
  currentAccount = "",
  onRefresh,
  busy,
}) {
  const [filter, setFilter] = useState("all");

  const getPoolSymbol = (pid) => {
    const p = pools.find((item) => item.pid === Number(pid));
    return p ? p.symbol : `Pool #${pid}`;
  };

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (filter === "all") return true;
      if (filter === "mine") {
        if (!currentAccount || !ev.user) return false;
        return ev.user.toLowerCase() === currentAccount.toLowerCase();
      }
      if (filter === "admin") {
        return ["PoolAdded", "PoolUpdated", "RewardPerSecondUpdated"].includes(
          ev.type
        );
      }
      return ev.type === filter;
    });
  }, [events, filter, currentAccount]);

  return (
    <div className="feed-card">
      <div className="feed-header">
        <div>
          <h2>Nhật ký Sự kiện On-Chain</h2>
          <p className="brand-subtitle">
            Cache tăng dần theo block mới nhất — mọi giao dịch Deposit, Harvest,
            Withdraw, Emergency và cấu hình MasterChef.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-surface btn-sm"
          disabled={busy}
          onClick={onRefresh}
        >
          Đồng bộ lại
        </button>
      </div>

      <div className="feed-filters" role="group" aria-label="Lọc sự kiện">
        {FILTER_OPTIONS.map((opt) => {
          const disabled = opt.id === "mine" && !currentAccount;
          return (
            <button
              key={opt.id}
              type="button"
              className={`chip-btn ${filter === opt.id ? "active" : ""}`}
              style={
                filter === opt.id
                  ? {
                      background: "var(--accent-amber-soft)",
                      borderColor: "var(--accent-amber-border)",
                      color: "#b45309",
                    }
                  : undefined
              }
              disabled={disabled}
              title={disabled ? "Kết nối ví để lọc theo ví của bạn" : ""}
              onClick={() => setFilter(opt.id)}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {filteredEvents.length === 0 ? (
        <div className="empty-feed">
          {events.length === 0
            ? "Chưa có sự kiện nào được ghi nhận trên blockchain local. Hãy thử Approve → Deposit để xem log xuất hiện trực tiếp tại đây."
            : "Không có sự kiện nào khớp với bộ lọc hiện tại."}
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
              {filteredEvents.map((ev) => {
                const meta = EVENT_META[ev.type] || {
                  cls: "event-admin",
                  label: ev.type,
                };
                let detail = "";
                if (
                  ev.type === "Deposit" ||
                  ev.type === "Withdraw" ||
                  ev.type === "EmergencyWithdraw"
                ) {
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
                      <span className="mono">
                        {ev.user ? getAccountLabel(ev.user) : "Owner"}
                      </span>
                    </td>
                    <td className="mono">{detail}</td>
                    <td
                      className="mono"
                      style={{ color: "var(--text-muted)" }}
                      title={ev.txHash}
                    >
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
