# Bộ sơ đồ hệ thống Yield Farming (MasterChef)

Tài liệu chứa các sơ đồ chuẩn khớp 100% với mã nguồn hiện tại trong `contracts/` và `frontend/`. Có thể xem trực tiếp trên GitHub/VS Code hoặc dán từng khối vào [mermaid.live](https://mermaid.live) để xuất ảnh `.png`/`.svg` chèn vào báo cáo Word/PDF.

---

## 1. Sơ đồ kiến trúc tổng quan

```mermaid
flowchart LR
    U["Người dùng"] --> FE1["User App: MasterChef Farms (/)"]
    O["Chủ sở hữu (Owner)"] --> FE2["Owner Console (/admin.html)"]

    subgraph Frontend["Frontend Multi-page (React 18 + Vite 5 + ethers v6)"]
        FE1
        FE2
        OR["Demo Oracle (Simulated USD) & ROI Calc"]
        AF["Activity Feed (Incremental Block Cache)"]
    end

    FE1 --> MM["MetaMask / Local Demo Wallet"]
    FE2 --> MM
    MM -- "Ký giao dịch RPC (ChainId 31337)" --> HN["Hardhat Local Node"]

    subgraph SmartContracts["Smart Contracts (Solidity 0.8.24)"]
        MC["MasterChef"]
        RT["RewardToken (FARM - ERC20Capped)"]
        LP1["MockLPToken Pool 0 (LP1)"]
        LP2["MockLPToken Pool 1 (LP2)"]
    end

    HN --> MC
    MC -- "mint thưởng" --> RT
    MC -- "safeTransfer / safeTransferFrom" --> LP1
    MC -- "safeTransfer / safeTransferFrom" --> LP2
```

---

## 2. Sơ đồ Use Case

```mermaid
flowchart LR
    User["Tác nhân: User"]
    Owner["Tác nhân: Owner"]

    subgraph UserActions["Chức năng Người dùng (/)"]
        UC1["Faucet (+100 Mock LP)"]
        UC2["Approve LP Token"]
        UC3["Deposit (Stake LP)"]
        UC4["Withdraw (Unstake LP)"]
        UC5["Harvest / Harvest All"]
        UC6["Emergency Withdraw (Bỏ thưởng)"]
        UC7["Xem Pending Reward, TVL / APR / APY"]
        UC8["Tính ROI (Demo Oracle) & Xem Nhật ký"]
    end

    subgraph OwnerActions["Chức năng Quản trị (/admin.html · onlyOwner)"]
        OC1["Add Pool (add)"]
        OC2["Cập nhật trọng số (set)"]
        OC3["Đổi tốc độ phát thưởng (updateRewardPerSecond)"]
        OC4["Xem Sơ đồ Kiến trúc & Audit Quyền"]
    end

    User --> UC1
    User --> UC2
    User --> UC3
    User --> UC4
    User --> UC5
    User --> UC6
    User --> UC7
    User --> UC8

    Owner --> OC1
    Owner --> OC2
    Owner --> OC3
    Owner --> OC4
```

---

## 3. Sơ đồ tuần tự (Sequence Diagram): Approve → Deposit → Harvest → Withdraw

```mermaid
sequenceDiagram
    actor User
    participant UI as "Frontend / MetaMask"
    participant LP as "MockLPToken (LP1)"
    participant MC as "MasterChef"
    participant RT as "RewardToken (FARM)"

    User->>UI: Nhập số lượng LP và nhấn Approve
    UI->>LP: approve(masterChef, amount)
    LP-->>UI: Xác nhận allowance

    User->>UI: Nhập số lượng LP và nhấn Deposit
    UI->>MC: deposit(pid, amount)
    MC->>MC: updatePool(pid)
    MC->>LP: safeTransferFrom(user, masterChef, amount)
    MC->>MC: Cập nhật user.amount, pool.totalStaked, user.rewardDebt
    MC-->>UI: Emit Deposit(user, pid, received)

    Note over MC,UI: Thời gian trôi qua (block.timestamp tăng, UI poll mỗi 3s)
    UI->>MC: pendingReward(pid, user)
    MC-->>UI: Trả về số FARM đang chờ

    User->>UI: Nhấn Harvest
    UI->>MC: harvest(pid)
    MC->>MC: updatePool(pid) & cập nhật user.rewardDebt
    MC->>RT: mint(user, toMint) (trong giới hạn cap)
    MC-->>UI: Emit Harvest(user, pid, minted)

    User->>UI: Nhấn Withdraw
    UI->>MC: withdraw(pid, amount)
    MC->>MC: updatePool(pid), auto-harvest pending, trừ totalStaked
    MC->>RT: mint(user, pending)
    MC->>LP: safeTransfer(user, amount)
    MC-->>UI: Emit Withdraw(user, pid, amount)
```

---

## 4. Sơ đồ cấu trúc hợp đồng (Class Diagram)

```mermaid
classDiagram
    class Ownable {
        <<OpenZeppelin>>
        +owner() address
        +transferOwnership(newOwner)
    }

    class ReentrancyGuard {
        <<OpenZeppelin>>
        #nonReentrant()
    }

    class ERC20 {
        <<OpenZeppelin>>
        +balanceOf(account) uint256
        +approve(spender, amount) bool
        +transferFrom(from, to, amount) bool
    }

    class ERC20Capped {
        <<OpenZeppelin>>
        +cap() uint256
        #_update(from, to, value)
    }

    class RewardToken {
        +constructor(cap_)
        +mint(to, amount)
        #_update(from, to, value)
    }

    class MockLPToken {
        +constructor(name_, symbol_)
        +mint(to, amount)
    }

    class MasterChef {
        +RewardToken rewardToken
        +uint256 rewardPerSecond
        +uint256 startTime
        +uint256 totalAllocPoint
        +PoolInfo[] poolInfo
        +mapping userInfo
        +mapping poolExists
        +add(allocPoint, lpToken, withUpdate)
        +set(pid, allocPoint, withUpdate)
        +updateRewardPerSecond(newRate)
        +updatePool(pid)
        +massUpdatePools()
        +pendingReward(pid, user) uint256
        +deposit(pid, amount)
        +withdraw(pid, amount)
        +harvest(pid)
        +emergencyWithdraw(pid)
        #_safeRewardMint(to, amount) uint256
    }

    class PoolInfo {
        <<struct>>
        +IERC20 lpToken
        +uint256 allocPoint
        +uint256 lastRewardTime
        +uint256 accRewardPerShare
        +uint256 totalStaked
    }

    class UserInfo {
        <<struct>>
        +uint256 amount
        +uint256 rewardDebt
    }

    ERC20 <|-- ERC20Capped
    ERC20Capped <|-- RewardToken
    Ownable <|-- RewardToken
    ERC20 <|-- MockLPToken
    Ownable <|-- MasterChef
    ReentrancyGuard <|-- MasterChef
    MasterChef *-- PoolInfo : contains
    MasterChef *-- UserInfo : contains
    MasterChef --> RewardToken : mints
    MasterChef --> MockLPToken : stakes via IERC20
```

---

## 5. Sơ đồ luồng tính thưởng & giới hạn tổng cung (`updatePool` + `_safeRewardMint`)

```mermaid
flowchart TD
    A["Gọi updatePool(pid)"] --> B{"block.timestamp > lastRewardTime?"}
    B -- "Không" --> Z["Kết thúc"]
    B -- "Có" --> C{"totalStaked == 0 hoặc totalAllocPoint == 0?"}
    C -- "Có" --> D["Chỉ cập nhật lastRewardTime = block.timestamp"]
    C -- "Không" --> E["Tính reward = elapsed * rewardPerSecond * allocPoint / totalAllocPoint"]
    E --> F["accRewardPerShare += reward * 1e12 / totalStaked"]
    F --> G["Cập nhật lastRewardTime = block.timestamp"]

    H["Trả thưởng _safeRewardMint(to, pending)"] --> I["remaining = rewardToken.cap() - rewardToken.totalSupply()"]
    I --> J{"pending > remaining?"}
    J -- "Có" --> K["toMint = remaining (chạm cap, không revert)"]
    J -- "Không" --> L["toMint = pending"]
    K --> M["rewardToken.mint(to, toMint) nếu toMint > 0"]
    L --> M
```
