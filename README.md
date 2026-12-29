# Hệ thống Yield Farming (MasterChef)

Hệ thống farm token kiểu MasterChef (SushiSwap / PancakeSwap) xây dựng bằng Solidity `0.8.24`, OpenZeppelin v5, Hardhat 2 và giao diện React + Vite + ethers v6.

## Thành phần chính
- `contracts/RewardToken.sol`: Token thưởng `FARM` (`ERC20Capped`), chỉ `MasterChef` (owner) được quyền mint.
- `contracts/MockLPToken.sol`: LP token giả lập dùng cho test và faucet local.
- `contracts/MasterChef.sol`: Hợp đồng farm nhiều pool (`allocPoint`), phân chia thưởng theo giây và tỷ lệ stake, có `harvest`, `emergencyWithdraw`, `ReentrancyGuard`, `SafeERC20`.
- `scripts/deploy.js`: Deploy toàn bộ hợp đồng, thêm 2 pool (`LP1`, `LP2`), mint 1000 LP mỗi loại cho 3 tài khoản đầu và xuất ABI/địa chỉ sang `frontend/src/contracts.json`.
- `scripts/simulate.js`: Mô phỏng Alice & Bob stake theo tỷ lệ 1:3 trên mạng in-process.
- `frontend/`: Giao diện kết nối ví MetaMask, Faucet LP, Approve, Deposit, Withdraw, Harvest và Emergency Withdraw.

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
4. Cấu hình MetaMask:
   - Thêm mạng mới: RPC URL `http://127.0.0.1:8545`, Chain ID `31337`, Currency Symbol `ETH`.
   - Import private key của Account `#0` (hoặc `#1`, `#2`) từ output của `npm run node` (các tài khoản này đã có sẵn 10,000 ETH và 1,000 LP1/LP2).
   - **Lưu ý quan trọng:** Mỗi lần tắt và bật lại `npm run node`, blockchain reset về block 0. Bạn cần chạy lại `npm run deploy:local` và trong MetaMask vào **Settings → Advanced → Clear activity tab data** để tránh lỗi lệch nonce.
