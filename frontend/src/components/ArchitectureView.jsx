import { useState } from "react";
import { formatCompactSupply, formatToken, shortAddress } from "../utils/format";

export default function ArchitectureView({
  contracts,
  masterChefOwner,
  rewardTokenOwner,
  rewardPerSecond,
  rewardCap,
  totalAllocPoint,
}) {
  const [copied, setCopied] = useState("");

  const copyAddr = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const rows = [
    {
      label: "MasterChef (Hợp đồng chính)",
      address: contracts?.masterChef?.address,
    },
    {
      label: "RewardToken (FARM · ERC20Capped)",
      address: contracts?.rewardToken?.address,
    },
    ...(contracts?.lpTokens || []).map((t, i) => ({
      label: `Pool #${i} · MockLPToken (${t.symbol})`,
      address: t.address,
    })),
    {
      label: "MasterChef Owner (Admin)",
      address: masterChefOwner,
    },
    {
      label: "RewardToken Owner (Quyền mint)",
      address: rewardTokenOwner,
    },
  ];

  return (
    <div className="arch-layout">
      <div className="arch-card">
        <h2>Kiến trúc 3 Hợp đồng thông minh</h2>
        <p className="lead">
          Người dùng không gửi tiền cho cá nhân nào — toàn bộ việc giữ LP và
          phân phối phần thưởng FARM đều do smart contract tự động thực thi trên
          blockchain.
        </p>

        <div className="diagram-grid">
          <div className="diag-box">
            <div className="diag-tag">Token Stake · ERC-20</div>
            <h3>MockLPToken (LP1, LP2)</h3>
            <ul>
              <li>Đại diện biên lai góp thanh khoản</li>
              <li>Có hàm <code>mint()</code> công khai (Faucet test)</li>
              <li>Cần <code>approve()</code> trước khi Deposit</li>
            </ul>
          </div>

          <div className="diag-connector">
            <span className="arrow">→</span>
            <div>safeTransferFrom</div>
          </div>

          <div className="diag-box core">
            <div className="diag-tag">Bộ não hệ thống</div>
            <h3>MasterChef.sol</h3>
            <ul>
              <li>Quản lý đa pool theo <code>allocPoint</code> (tổng {totalAllocPoint.toString()})</li>
              <li>Tốc độ phát thải: <code>{formatToken(rewardPerSecond, 2)} FARM/s</code></li>
              <li>Bảo vệ: <code>ReentrancyGuard</code>, <code>SafeERC20</code></li>
              <li>Chống thao túng: lưu biến <code>totalStaked</code> riêng</li>
            </ul>
          </div>

          <div className="diag-connector">
            <span className="arrow">→</span>
            <div>mint() (onlyOwner)</div>
          </div>

          <div className="diag-box reward">
            <div className="diag-tag">Token Thưởng · ERC20Capped</div>
            <h3>RewardToken (FARM)</h3>
            <ul>
              <li>Giới hạn cung tối đa: <code>{formatCompactSupply(rewardCap)} FARM</code></li>
              <li>Quyền <code>owner</code> đã chuyển cho MasterChef</li>
              <li>Chạm trần cap sẽ dừng mint, không khóa rút LP</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="arch-card">
        <h2>Địa chỉ hợp đồng đang chạy (Localhost #31337)</h2>
        <p className="lead">
          Nhấn <strong>Copy</strong> để sao chép nhanh địa chỉ khi giải thích
          hoặc kiểm tra trên Hardhat / MetaMask.
        </p>

        <div className="address-table">
          {rows.map((r) => (
            <div key={r.label} className="addr-row">
              <div className="addr-info">
                <span>{r.label}</span>
                <code title={r.address || ""}>{r.address ? r.address : "—"}</code>
              </div>
              {r.address && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => copyAddr(r.label, r.address)}
                >
                  {copied === r.label ? "Đã copy" : "Copy"}
                </button>
              )}
            </div>
          ))}
        </div>
        {masterChefOwner && rewardTokenOwner && (
          <p className="lead" style={{ marginTop: 14, marginBottom: 0 }}>
            Kiểm tra bảo mật nhanh: <code>RewardToken.owner()</code> là{" "}
            <strong style={{ color: "var(--accent-emerald)" }}>
              {shortAddress(rewardTokenOwner)} (MasterChef)
            </strong>{" "}
            chứ không phải ví cá nhân <code>{shortAddress(masterChefOwner)}</code>{" "}
            — nên admin cũng không thể tự ý in thêm FARM.
          </p>
        )}
      </div>

      <div className="arch-card">
        <h2>Giải thích nhanh cho người mới (Cheat sheet thuyết trình)</h2>
        <p className="lead">6 khái niệm cốt lõi để trình bày mạch lạc trên lớp.</p>
        <div className="glossary-grid">
          <div className="glossary-item">
            <strong>1. Approve</strong>
            <p>
              Chuẩn ERC-20 cấm hợp đồng tự lấy tiền từ ví người dùng. Phải ký ủy
              quyền cho MasterChef trước khi gọi Deposit.
            </p>
          </div>
          <div className="glossary-item">
            <strong>2. allocPoint</strong>
            <p>
              Trọng số chia thưởng giữa các pool. Pool có Alloc càng cao thì nhận
              phần trăm trên tổng <code>rewardPerSecond</code> càng lớn.
            </p>
          </div>
          <div className="glossary-item">
            <strong>3. accRewardPerShare</strong>
            <p>
              Số FARM tích lũy trên mỗi 1 LP kể từ đầu. Nhân với <code>1e12</code>{" "}
              để tránh mất độ chính xác số thập phân trong Solidity.
            </p>
          </div>
          <div className="glossary-item">
            <strong>4. rewardDebt</strong>
            <p>
              Mốc thưởng "đã chốt trước đó" để người vào sau không thể ăn phần
              thưởng của những giây trước khi họ stake.
            </p>
          </div>
          <div className="glossary-item">
            <strong>5. totalStaked riêng</strong>
            <p>
              Hợp đồng không dùng <code>balanceOf(this)</code> mà tự đếm{" "}
              <code>totalStaked</code>, ngăn kẻ xấu gửi LP trực tiếp làm sai lệch
              tỷ lệ chia thưởng.
            </p>
          </div>
          <div className="glossary-item">
            <strong>6. Emergency Withdraw</strong>
            <p>
              Lối thoát khẩn cấp khi xảy ra lỗi: rút ngay 100% LP gốc về ví nhưng
              bỏ qua toàn bộ phần thưởng FARM chưa thu hoạch.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
