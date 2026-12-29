# Tài liệu chi tiết — Hệ thống Yield Farming (MasterChef)

Tài liệu này mô tả đầy đủ kiến trúc, cơ chế toán học, các thành phần hợp đồng thông minh, kiểm thử và giao diện người dùng của hệ thống **Yield Farming** xây dựng bằng **Solidity 0.8.24**, **OpenZeppelin v5**, **Hardhat 2** và **React + Vite + ethers v6**.

---

## 1. Tổng quan & Cấu trúc thư mục

```text
BlockChain/
├── contracts/
│   ├── RewardToken.sol       # Token phần thưởng FARM (ERC20 có giới hạn tổng cung)
│   ├── MockLPToken.sol       # LP token giả lập dùng cho test & faucet local
│   └── MasterChef.sol        # Hợp đồng farm chính (nhiều pool, chia thưởng theo giây)
├── scripts/
│   ├── deploy.js             # Deploy contracts, tạo 2 pool, xuất ABI/địa chỉ cho frontend
│   └── simulate.js           # Kịch bản mô phỏng Alice & Bob stake theo tỷ lệ 1:3
├── test/
│   └── MasterChef.test.js    # Bộ 16 unit tests kiểm tra toàn bộ logic và edge cases
├── frontend/
│   ├── index.html            # User App (MasterChef Farms — /)
│   ├── admin.html            # Owner Console (MasterChef Kitchen — /admin.html)
│   ├── vite.config.js        # Multi-page build + rewrite /admin -> /admin.html
│   ├── package.json
│   └── src/
│       ├── main.jsx
│       ├── admin-main.jsx
│       ├── App.jsx           # Giao diện người dùng (Cards/Table, Harvest All, ROI Calc)
│       ├── AdminApp.jsx      # Cổng quản trị onlyOwner + kiến trúc & audit
│       ├── App.css           # Theme sáng/ấm MasterChef (PancakeSwap/SushiSwap inspired)
│       ├── components/
│       │   ├── OverviewStrip.jsx
│       │   ├── PoolCard.jsx
│       │   ├── PoolTable.jsx
│       │   ├── RoiCalculatorModal.jsx
│       │   ├── ActivityFeed.jsx
│       │   ├── ArchitectureView.jsx
│       │   └── TokenIcons.jsx
│       ├── utils/
│       │   ├── onchain.js    # Snapshot, MetaMask network switch & incremental event cache
│       │   ├── mockOracle.js # Demo Oracle (Simulated USD), TVL/APR/APY & ROI
│       │   └── format.js     # Format số, địa chỉ và tài khoản demo
│       └── contracts.json    # Sinh tự động khi chạy deploy:local
├── hardhat.config.js         # Cấu hình compiler 0.8.24 và auto-mine mỗi 3 giây
├── package.json
├── README.md
└── DOCS.md                   # File tài liệu này
```

---

## 2. Kiến trúc Smart Contracts

```mermaid
flowchart LR
    U["Người dùng (MetaMask)"] -- "deposit / withdraw / harvest / emergencyWithdraw" --> MC["MasterChef"]
    MC -- "mint thưởng (khi còn cap)" --> RT["RewardToken (FARM, ERC20Capped)"]
    MC -- "giữ & trả LP" --> LP1["Pool 0: LP1 (allocPoint = 1000)"]
    MC -- "giữ & trả LP" --> LP2["Pool 1: LP2 (allocPoint = 500)"]
    O["Owner"] -- "add / set / updateRewardPerSecond" --> MC
```

### 2.1. `RewardToken.sol`
- **Kế thừa:** `ERC20("Farm Token", "FARM")`, `ERC20Capped(cap_)`, `Ownable(msg.sender)`.
- **Mục đích:** Đại diện cho token phần thưởng `FARM` phát hành cho người dùng stake LP.
- **Cơ chế:**
  - Hàm `mint(address to, uint256 amount)` chỉ `owner` được gọi (`onlyOwner`). Sau khi deploy, quyền `owner` được chuyển cho `MasterChef`.
  - Override `_update(address from, address to, uint256 value)` theo chuẩn OpenZeppelin v5 (`override(ERC20, ERC20Capped)`) để `ERC20Capped` kiểm tra tổng cung không vượt quá `cap_`.
  - Trong `scripts/deploy.js`, tổng cung tối đa được đặt là `100,000,000 FARM`.

### 2.2. `MockLPToken.sol`
- **Kế thừa:** `ERC20(name_, symbol_)`.
- **Mục đích:** Giả lập LP token (cặp thanh khoản DEX) để kiểm thử và mô phỏng trên mạng local.
- **Lưu ý:** Có hàm `mint(address to, uint256 amount)` public (ai cũng gọi được) phục vụ test và nút **Faucet (+100 LP)** trên giao diện. **Không dùng hợp đồng này trên mainnet.**

### 2.3. `MasterChef.sol`
Kế thừa `Ownable`, `ReentrancyGuard`, sử dụng `SafeERC20 for IERC20`.

#### Cấu trúc dữ liệu
- `ACC_REWARD_PRECISION = 1e12`: hệ số phóng đại để tránh sai số làm tròn khi chia số nguyên trong Solidity.
- `UserInfo`:
  - `amount`: tổng số LP người dùng đang stake trong pool.
  - `rewardDebt`: phần thưởng tích luỹ tương ứng với thời điểm user thay đổi số dư stake (dùng để loại trừ phần thưởng sinh ra trước khi user tham gia).
- `PoolInfo`:
  - `lpToken`: địa chỉ hợp đồng LP token của pool.
  - `allocPoint`: trọng số phân bổ thưởng của pool.
  - `lastRewardTime`: timestamp gần nhất mà `accRewardPerShare` của pool được cập nhật.
  - `accRewardPerShare`: tổng thưởng tích luỹ trên mỗi 1 đơn vị LP (đã nhân `1e12`).
  - `totalStaked`: tổng số LP đang stake thực tế thông qua `deposit`/`withdraw` (tự đếm riêng, không dùng `lpToken.balanceOf(address(this))`).
- `poolExists`: mapping `IERC20 => bool` đảm bảo mỗi LP token chỉ tồn tại tối đa 1 pool.

#### Toán học chia thưởng ($O(1)$)
Thay vì lặp qua danh sách toàn bộ người dùng mỗi giây, `MasterChef` chỉ cập nhật biến tích luỹ của pool khi có tương tác (`updatePool(pid)`):

1. **Thời gian trôi qua:**
   $$\Delta t = \text{block.timestamp} - \text{pool.lastRewardTime}$$
2. **Thưởng sinh ra cho pool $\text{pid}$:**
   $$\text{reward} = \frac{\Delta t \times \text{rewardPerSecond} \times \text{pool.allocPoint}}{\text{totalAllocPoint}}$$
3. **Cập nhật thưởng tích luỹ trên mỗi LP:**
   $$\text{pool.accRewardPerShare} \mathrel{+}= \frac{\text{reward} \times 10^{12}}{\text{pool.totalStaked}}$$
4. **Phần thưởng chờ (`pendingReward`) của user:**
   $$\text{pending} = \frac{\text{user.amount} \times \text{accRewardPerShare}}{10^{12}} - \text{user.rewardDebt}$$
5. **Cập nhật `rewardDebt` sau mỗi lần `deposit`, `withdraw` hoặc `harvest`:**
   $$\text{user.rewardDebt} = \frac{\text{user.amount} \times \text{pool.accRewardPerShare}}{10^{12}}$$

**Ví dụ minh hoạ:**
Giả sử Pool 0 phát `1 FARM/giây`. Alice stake `100 LP`, Bob stake `300 LP` tại cùng thời điểm bắt đầu (tổng `400 LP`).
- Sau `120 giây`, pool sinh ra `120 FARM` → mỗi LP tăng thêm `120 / 400 = 0.3 FARM`.
- Alice nhận `100 × 0.3 = 30 FARM`; Bob nhận `300 × 0.3 = 90 FARM` (đúng tỷ lệ `1:3`).
- Nếu Carol vào sau ở giây thứ `120`, `rewardDebt` của Carol được tính theo `accRewardPerShare` tại giây `120` nên Carol có `pending = 0`, hoàn toàn không nhận thưởng của 120 giây trước đó.

#### Danh sách các hàm chính
- **Quản trị (`onlyOwner`):**
  - `add(allocPoint, lpToken, withUpdate)`: thêm pool mới, kiểm tra địa chỉ khác `0` và chưa tồn tại trong `poolExists`. Nếu `withUpdate = true` thì gọi `massUpdatePools()` trước.
  - `set(pid, allocPoint, withUpdate)`: cập nhật trọng số `allocPoint` của pool và đồng bộ `totalAllocPoint`.
  - `updateRewardPerSecond(newRate)`: luôn gọi `massUpdatePools()` để chốt thưởng ở tốc độ cũ trước khi áp dụng tốc độ mới.
- **Cập nhật & Xem:**
  - `poolLength()`: trả về tổng số pool.
  - `updatePool(pid)` / `massUpdatePools()`: cập nhật `accRewardPerShare` và `lastRewardTime`. Nếu `totalStaked == 0` hoặc `totalAllocPoint == 0`, chỉ cập nhật `lastRewardTime` (không chia cho 0, không phát thưởng vô ích).
  - `pendingReward(pid, user)`: hàm `view` mô phỏng phần thưởng user sẽ nhận tính tới `block.timestamp` hiện tại.
- **Người dùng (`nonReentrant`):**
  - `deposit(pid, amount)`: cập nhật pool, tính `pending`, nhận LP, cộng `user.amount` & `pool.totalStaked`, cập nhật `rewardDebt`, cuối cùng mint `pending` (auto-harvest).
  - `withdraw(pid, amount)`: kiểm tra `user.amount >= amount` (`"withdraw: not enough"`), cập nhật pool, tính `pending`, trừ `user.amount` & `pool.totalStaked`, cập nhật `rewardDebt`, mint `pending` rồi trả LP.
  - `harvest(pid)`: cập nhật pool, tính `pending`, cập nhật `rewardDebt` và mint thưởng cho user.
  - `emergencyWithdraw(pid)`: gọi `updatePool(pid)` để chốt phần thưởng cho các ví còn lại trước khi giảm `totalStaked`, rút toàn bộ `user.amount` LP về ví ngay lập tức, đặt `user.amount = 0` và `user.rewardDebt = 0`, bỏ qua toàn bộ thưởng đang chờ của người rút.

#### Các biện pháp an toàn đã áp dụng
1. **Chống Reentrancy:** Mọi hàm thay đổi số dư user đều gắn `nonReentrant` và tuân thủ cập nhật state (`rewardDebt`, `amount`, `totalStaked`) trước khi mint/chuyển token.
2. **An toàn với ERC20 không chuẩn:** Dùng `SafeERC20` (`safeTransfer`, `safeTransferFrom`).
3. **Chống donate LP làm lệch tỷ lệ:** Dùng biến `pool.totalStaked` thay vì `balanceOf(address(this))`, nên việc chuyển thẳng LP vào hợp đồng không làm sai lệch `accRewardPerShare`.
4. **An toàn với token có phí chuyển (fee-on-transfer):** Khi `deposit`, hợp đồng đo `balanceAfter - balanceBefore` để ghi nhận đúng số LP thực nhận.
5. **An toàn khi chạm trần cung (`_safeRewardMint`):** Nếu `pending` lớn hơn `cap() - totalSupply()`, hợp đồng chỉ mint phần còn lại thay vì revert, tránh tình trạng người dùng không thể `withdraw` khi `FARM` đạt tổng cung tối đa.

#### Events
`PoolAdded`, `PoolUpdated`, `RewardPerSecondUpdated`, `Deposit`, `Withdraw`, `Harvest`, `EmergencyWithdraw`.

---

## 3. Scripts & Kiểm thử

### 3.1. `scripts/deploy.js`
Khi chạy `npm run deploy:local` trên Hardhat node:
1. Deploy `RewardToken` với `cap = 100,000,000 FARM`.
2. Deploy 2 LP giả lập: `LP1` (`FARM-ETH LP`) và `LP2` (`FARM-USDT LP`).
3. Deploy `MasterChef` với `rewardPerSecond = 1 FARM/s` và `startTime` là timestamp block mới nhất.
4. Chuyển ownership của `RewardToken` sang `MasterChef`.
5. Thêm Pool 0 (`LP1`, `allocPoint = 1000`, chiếm 2/3 tổng thưởng) và Pool 1 (`LP2`, `allocPoint = 500`, chiếm 1/3 tổng thưởng).
6. Mint sẵn `1000 LP1` và `1000 LP2` cho 3 tài khoản đầu tiên của Hardhat node.
7. Đọc artifacts và ghi `chainId`, địa chỉ, ABI vào `frontend/src/contracts.json`.

### 3.2. `scripts/simulate.js`
Mô phỏng in-process: Alice stake `100 LP1`, Bob stake `300 LP1`, tua nhanh `100 giây` bằng `time.increase(100)`, sau đó cả hai cùng `harvest` và in bảng so sánh số dư `FARM` (tỷ lệ Bob/Alice xấp xỉ `3x`).

### 3.3. `test/MasterChef.test.js`
Gồm 16 unit tests bao phủ 4 nhóm:
1. **Deployment & Access Control:** kiểm tra `owner` của `RewardToken`, `poolLength`, `totalAllocPoint`, chặn trùng LP khi `add`, chặn non-owner gọi `add`/`set`/`updateRewardPerSecond`/`mint`.
2. **Reward Accrual & Distribution:** kiểm tra công thức 1 người stake 100s, 2 người stake tỷ lệ 1:3 từ cùng `startTime`, người vào sau không hưởng thưởng trước đó, donate trực tiếp LP không làm lệch chia thưởng.
3. **Withdraw, Harvest & EmergencyWithdraw:** chặn rút quá số dư, rút kèm auto-harvest, `harvest` reset `pendingReward` về 0, `emergencyWithdraw` trả đủ LP và xoá thưởng chờ.
4. **Dynamic Parameters, Cap, Fairness & Edge Cases:** kiểm tra đổi `allocPoint` và `rewardPerSecond` có hiệu lực từ mốc thay đổi, chạm `cap` không gây revert khi rút/harvest, phát đầy đủ 7 loại events, auto-harvest khi `deposit` lần 2, bảo toàn phần thưởng cho ví còn lại khi có người `emergencyWithdraw`, và kiểm tra các điều kiện biên (`ZeroAddress`, `invalid pid`, `add` với `withUpdate = true`, thao tác số lượng `0`).

---

## 4. Giao diện Frontend (`frontend/`)

Xây dựng bằng **React 18 + Vite 5 + ethers v6** với kiến trúc multi-page tách biệt rõ người dùng cuối và quản trị viên:

- **User App (`/` — `src/App.jsx`):**
  - Thiết kế **sáng/ấm** lấy cảm hứng từ PancakeSwap/SushiSwap với logo MasterChef riêng (`TokenIcons.jsx`) và icon cặp token kép (`FARM-ETH`, `FARM-USDT`).
  - Luôn hiển thị danh sách pool **kể cả trước khi kết nối ví** cùng các chỉ số `TVL`, `APR`, `APY`, `Multiplier` (`allocPoint / 100`).
  - Thanh điều khiển: lọc (`Tất cả` / `Đang stake`), tìm kiếm, sắp xếp (`PID`, `APR`, `TVL`, `AllocPoint`), chuyển đổi **`Cards / Table`**, nút **`Harvest All`** và **`RoiCalculatorModal`** (`1D` / `7D` / `30D` / `1Y`, lãi đơn hoặc lãi kép hàng ngày).
  - Phần học thuật (*Chế độ trình chiếu*, *Cổng Owner Console*, bảng giá *Demo Oracle*) được gom gọn vào menu tiện ích `⋯`; công thức on-chain (`accRewardPerShare`, `rewardDebt`, `lastRewardTime`) nằm trong drawer **Công thức** của từng pool.
- **Owner Console (`/admin.html` — `src/AdminApp.jsx`):**
  - Chặn truy cập UI nếu không phải `MasterChef.owner()` (đồng thời giải thích rõ bảo mật thực sự nằm ở modifier `onlyOwner` trong Solidity).
  - Quản lý `updateRewardPerSecond`, `set` (`allocPoint`), `add` (thêm pool mới), kèm tab **Sơ đồ & Kiến trúc** (`ArchitectureView`), **Kiểm tra Quyền & Bảo mật**, và **Nhật ký Quản trị**.
- **Tầng dữ liệu & Demo Oracle (`src/utils/`):**
  - `onchain.js`: dùng `import.meta.glob("../contracts.json", { eager: true })` để build an toàn kể cả khi chưa deploy; kiểm tra `chainId` (`31337`) và tự chuyển/thêm mạng trên MetaMask; **cache sự kiện tăng dần theo block (`lastQueriedBlock + 1`)** và tự reset cache khi chain reset.
  - `mockOracle.js`: cấu hình giá mô phỏng minh bạch (`Simulated USD`: `FARM = $1.50`, `LP1 = $12.00`, `LP2 = $2.00`) để tính `TVL`, `APR`, `APY` và `ROI` trên mạng local.
- **Cập nhật thời gian thực:** `setInterval` mỗi `3000 ms` đồng bộ với `mining: { auto: true, interval: 3000 }` trong `hardhat.config.js` để `pendingReward` tăng liên tục.
- **Nhật ký sự kiện (`ActivityFeed.jsx`):** hỗ trợ lọc `Tất cả`, `Ví của tôi`, `Deposit`, `Harvest`, `Withdraw`, `Emergency`, và `Quản trị`.

---

## 5. Hướng dẫn chạy nhanh

```bash
# 1. Cài đặt (nếu chạy trên máy mới)
npm install
npm --prefix frontend install

# 2. Kiểm thử & Coverage
npx hardhat compile
npx hardhat test
npx hardhat coverage
npx hardhat run scripts/simulate.js

# 3. Khởi chạy hệ thống local
npm run node           # Terminal 1: giữ node chạy liên tục
npm run deploy:local   # Terminal 2: deploy contracts và tạo contracts.json
npm run frontend       # Terminal 2: mở UI tại http://localhost:5173 (và /admin.html)
```

> **Lưu ý khi dùng MetaMask trên Hardhat local:** Mỗi lần khởi động lại `npm run node`, blockchain reset về block `0`. Cần chạy lại `npm run deploy:local` và chọn **Settings → Advanced → Clear activity tab data** trong MetaMask để tránh lỗi lệch nonce.
