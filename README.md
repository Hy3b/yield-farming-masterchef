# Hệ thống Yield Farming (MasterChef)

Hệ thống farm token kiểu **MasterChef** (lấy cảm hứng từ SushiSwap / PancakeSwap) xây dựng bằng **Solidity `0.8.24`**, **OpenZeppelin v5**, **Hardhat 2** và giao diện **React 18 + Vite 5 + ethers v6**.

## Thành phần chính

### Smart Contracts & Scripts
- `contracts/RewardToken.sol`: Token thưởng `FARM` (`ERC20Capped`), chỉ `MasterChef` (owner) được quyền mint.
- `contracts/MockLPToken.sol`: LP token giả lập (`LP1`, `LP2`) dùng cho test và faucet local.
- `contracts/MasterChef.sol`: Hợp đồng farm nhiều pool (`allocPoint`), phân chia thưởng theo giây và tỷ lệ stake thực tế (`totalStaked`), có `harvest`, `emergencyWithdraw` (gọi `updatePool` trước khi giảm `totalStaked`), `ReentrancyGuard`, `SafeERC20`, đo `balance delta` cho fee-on-transfer và `_safeRewardMint` khi chạm trần cap.
- `scripts/deploy.js`: Deploy toàn bộ hợp đồng, thêm 2 pool (`LP1`, `LP2`), mint `1000 LP` mỗi loại cho 3 tài khoản đầu và xuất ABI/địa chỉ sang `frontend/src/contracts.json`.
- `scripts/simulate.js`: Mô phỏng Alice & Bob stake theo tỷ lệ `1:3` trên mạng in-process.

### Giao diện Frontend (`frontend/`)
- **User App (`/` — `index.html`, `src/App.jsx`):** Phong cách DeFi Farming sáng/ấm (**MasterChef Farms**) — luôn hiển thị danh sách pool kể cả trước khi kết nối ví, kèm **TVL / APR / APY (`Simulated USD` qua Demo Oracle)**, **ROI Calculator**, **`Harvest All`**, bộ lọc (`Tất cả` / `Đang stake`), tìm kiếm, sắp xếp (`PID`, `APR`, `TVL`, `AllocPoint`), chuyển đổi **`Cards / Table`**, nút `+100 Faucet`, `Approve`, `Deposit`, `Withdraw`, `Harvest`, `Emergency Withdraw`, và **Nhật ký Sự kiện On-Chain** có lọc (`Tất cả`, `Ví của tôi`, theo loại event).
- **Owner Console (`/admin.html` — `src/AdminApp.jsx`):** Cổng quản trị **MasterChef Kitchen** tách biệt cho các hàm `onlyOwner` (`updateRewardPerSecond`, `set`, `add`), kiểm tra quyền trực tiếp on-chain, tab **Sơ đồ & Kiến trúc**, **Kiểm tra Quyền & Bảo mật**, và **Nhật ký Quản trị**.
- **Tiện ích client (`src/utils/`):**
  - `onchain.js`: Kết nối RPC/MetaMask, đọc snapshot giao thức và **cache event log tăng dần theo block** (`lastQueriedBlock + 1`, tự reset khi Hardhat node khởi động lại).
  - `mockOracle.js`: Cấu hình giá mô phỏng minh bạch (`Simulated USD`) để tính `TVL`, `APR`, `APY` và `ROI`.
  - `format.js`: Định dạng token, rút gọn địa chỉ, tài khoản demo local (`Admin #0`, `Alice #1`, `Bob #2`).

## Cài đặt
```bash
npm install
npm --prefix frontend install
```

## Chạy test, coverage & mô phỏng
```bash
npx hardhat compile
npx hardhat test
npx hardhat coverage
npx hardhat run scripts/simulate.js
```

## Chạy hệ thống local (Node + Deploy + Frontend)
1. Terminal 1 — bật blockchain local (tự mine mỗi 3 giây):
   ```bash
   npm run node
   ```
2. Terminal 2 — deploy hợp đồng lên localhost:
   ```bash
   npm run deploy:local
   ```
3. Terminal 2 — bật giao diện web:
   ```bash
   npm run frontend
   ```
   - User App: `http://localhost:5173/`
   - Owner Console: `http://localhost:5173/admin.html` (hoặc `/admin`)
4. Cấu hình MetaMask (hoặc dùng nút **Demo (Alice)** / **Kết nối Admin #0** khi chạy local):
   - Thêm mạng mới: RPC URL `http://127.0.0.1:8545`, Chain ID `31337`, Currency Symbol `ETH`.
   - Import private key của Account `#0` (Owner) hoặc `#1`, `#2` (Alice/Bob) từ output của `npm run node` (mỗi ví đã có sẵn 10,000 ETH và 1,000 LP1/LP2).
   - **Lưu ý quan trọng:** Mỗi lần tắt và bật lại `npm run node`, blockchain reset về block 0. Bạn cần chạy lại `npm run deploy:local` và trong MetaMask vào **Settings → Advanced → Clear activity tab data** để tránh lỗi lệch nonce.
