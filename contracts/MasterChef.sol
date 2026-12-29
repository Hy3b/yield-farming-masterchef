// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "./RewardToken.sol";

/// @title MasterChef
/// @notice Multi-pool yield farming contract distributing capped RewardToken per second.
contract MasterChef is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 private constant ACC_REWARD_PRECISION = 1e12;

    struct UserInfo {
        uint256 amount;
        uint256 rewardDebt;
    }

    struct PoolInfo {
        IERC20 lpToken;
        uint256 allocPoint;
        uint256 lastRewardTime;
        uint256 accRewardPerShare;
        uint256 totalStaked; // tracked explicitly so direct token transfers cannot skew shares
    }

    RewardToken public immutable rewardToken;
    uint256 public rewardPerSecond;
    uint256 public startTime;
    uint256 public totalAllocPoint;

    PoolInfo[] public poolInfo;
    mapping(uint256 => mapping(address => UserInfo)) public userInfo;
    mapping(IERC20 => bool) public poolExists;

    event Deposit(address indexed user, uint256 indexed pid, uint256 amount);
    event Withdraw(address indexed user, uint256 indexed pid, uint256 amount);
    event Harvest(address indexed user, uint256 indexed pid, uint256 amount);
    event EmergencyWithdraw(address indexed user, uint256 indexed pid, uint256 amount);
    event PoolAdded(uint256 indexed pid, address indexed lpToken, uint256 allocPoint);
    event PoolUpdated(uint256 indexed pid, uint256 allocPoint);
    event RewardPerSecondUpdated(uint256 oldRate, uint256 newRate);

    constructor(
        RewardToken _rewardToken,
        uint256 _rewardPerSecond,
        uint256 _startTime
    ) Ownable(msg.sender) {
        require(address(_rewardToken) != address(0), "MasterChef: zero reward token");
        rewardToken = _rewardToken;
        rewardPerSecond = _rewardPerSecond;
        startTime = _startTime;
    }

    function poolLength() external view returns (uint256) {
        return poolInfo.length;
    }

    /// @notice Adds a new LP staking pool; reverts if the LP token is already registered.
    function add(uint256 _allocPoint, IERC20 _lpToken, bool _withUpdate) external onlyOwner {
        require(address(_lpToken) != address(0), "MasterChef: zero lp token");
        require(!poolExists[_lpToken], "MasterChef: pool already exists");

        if (_withUpdate) {
            massUpdatePools();
        }

        uint256 lastRewardTime = block.timestamp > startTime ? block.timestamp : startTime;
        totalAllocPoint += _allocPoint;
        poolExists[_lpToken] = true;

        poolInfo.push(
            PoolInfo({
                lpToken: _lpToken,
                allocPoint: _allocPoint,
                lastRewardTime: lastRewardTime,
                accRewardPerShare: 0,
                totalStaked: 0
            })
        );

        emit PoolAdded(poolInfo.length - 1, address(_lpToken), _allocPoint);
    }

    /// @notice Updates a pool's allocation weight.
    function set(uint256 _pid, uint256 _allocPoint, bool _withUpdate) external onlyOwner {
        require(_pid < poolInfo.length, "MasterChef: invalid pid");

        if (_withUpdate) {
            massUpdatePools();
        }

        totalAllocPoint = totalAllocPoint - poolInfo[_pid].allocPoint + _allocPoint;
        poolInfo[_pid].allocPoint = _allocPoint;

        emit PoolUpdated(_pid, _allocPoint);
    }

    /// @notice Updates global reward emission rate after checkpointing all pools.
    function updateRewardPerSecond(uint256 _newRate) external onlyOwner {
        massUpdatePools();
        uint256 oldRate = rewardPerSecond;
        rewardPerSecond = _newRate;
        emit RewardPerSecondUpdated(oldRate, _newRate);
    }

    /// @notice Returns accrued but unclaimed reward tokens for a user in a pool.
    function pendingReward(uint256 _pid, address _user) external view returns (uint256) {
        require(_pid < poolInfo.length, "MasterChef: invalid pid");
        PoolInfo storage pool = poolInfo[_pid];
        UserInfo storage user = userInfo[_pid][_user];

        uint256 accRewardPerShare = pool.accRewardPerShare;
        uint256 lpSupply = pool.totalStaked;

        if (block.timestamp > pool.lastRewardTime && lpSupply > 0 && totalAllocPoint > 0) {
            uint256 elapsed = block.timestamp - pool.lastRewardTime;
            uint256 reward = (elapsed * rewardPerSecond * pool.allocPoint) / totalAllocPoint;
            accRewardPerShare += (reward * ACC_REWARD_PRECISION) / lpSupply;
        }

        return (user.amount * accRewardPerShare) / ACC_REWARD_PRECISION - user.rewardDebt;
    }

    /// @notice Updates reward variables of all pools.
    function massUpdatePools() public {
        uint256 length = poolInfo.length;
        for (uint256 pid = 0; pid < length; ++pid) {
            updatePool(pid);
        }
    }

    /// @notice Updates accumulated reward per share for the given pool up to current timestamp.
    function updatePool(uint256 _pid) public {
        require(_pid < poolInfo.length, "MasterChef: invalid pid");
        PoolInfo storage pool = poolInfo[_pid];

        if (block.timestamp <= pool.lastRewardTime) {
            return;
        }

        uint256 lpSupply = pool.totalStaked;
        if (lpSupply == 0 || totalAllocPoint == 0) {
            pool.lastRewardTime = block.timestamp;
            return;
        }

        uint256 elapsed = block.timestamp - pool.lastRewardTime;
        uint256 reward = (elapsed * rewardPerSecond * pool.allocPoint) / totalAllocPoint;
        pool.accRewardPerShare += (reward * ACC_REWARD_PRECISION) / lpSupply;
        pool.lastRewardTime = block.timestamp;
    }

    /// @notice Stakes LP tokens and automatically harvests any pending reward.
    function deposit(uint256 _pid, uint256 _amount) external nonReentrant {
        require(_pid < poolInfo.length, "MasterChef: invalid pid");
        PoolInfo storage pool = poolInfo[_pid];
        UserInfo storage user = userInfo[_pid][msg.sender];

        updatePool(_pid);

        uint256 pending = (user.amount * pool.accRewardPerShare) / ACC_REWARD_PRECISION - user.rewardDebt;
        uint256 received = _amount;

        if (_amount > 0) {
            // Measure actual balance delta so fee-on-transfer LP tokens do not over-credit user shares
            uint256 balanceBefore = pool.lpToken.balanceOf(address(this));
            pool.lpToken.safeTransferFrom(msg.sender, address(this), _amount);
            received = pool.lpToken.balanceOf(address(this)) - balanceBefore;
            user.amount += received;
            pool.totalStaked += received;
        }

        user.rewardDebt = (user.amount * pool.accRewardPerShare) / ACC_REWARD_PRECISION;

        if (pending > 0) {
            uint256 minted = _safeRewardMint(msg.sender, pending);
            if (minted > 0) {
                emit Harvest(msg.sender, _pid, minted);
            }
        }

        emit Deposit(msg.sender, _pid, received);
    }

    /// @notice Unstakes LP tokens and automatically harvests any pending reward.
    function withdraw(uint256 _pid, uint256 _amount) external nonReentrant {
        require(_pid < poolInfo.length, "MasterChef: invalid pid");
        PoolInfo storage pool = poolInfo[_pid];
        UserInfo storage user = userInfo[_pid][msg.sender];
        require(user.amount >= _amount, "withdraw: not enough");

        updatePool(_pid);

        uint256 pending = (user.amount * pool.accRewardPerShare) / ACC_REWARD_PRECISION - user.rewardDebt;

        if (_amount > 0) {
            user.amount -= _amount;
            pool.totalStaked -= _amount;
        }
        user.rewardDebt = (user.amount * pool.accRewardPerShare) / ACC_REWARD_PRECISION;

        if (pending > 0) {
            uint256 minted = _safeRewardMint(msg.sender, pending);
            if (minted > 0) {
                emit Harvest(msg.sender, _pid, minted);
            }
        }

        if (_amount > 0) {
            pool.lpToken.safeTransfer(msg.sender, _amount);
        }

        emit Withdraw(msg.sender, _pid, _amount);
    }

    /// @notice Claims pending reward tokens without changing staked LP balance.
    function harvest(uint256 _pid) external nonReentrant {
        require(_pid < poolInfo.length, "MasterChef: invalid pid");
        PoolInfo storage pool = poolInfo[_pid];
        UserInfo storage user = userInfo[_pid][msg.sender];

        updatePool(_pid);

        uint256 pending = (user.amount * pool.accRewardPerShare) / ACC_REWARD_PRECISION - user.rewardDebt;
        user.rewardDebt = (user.amount * pool.accRewardPerShare) / ACC_REWARD_PRECISION;

        uint256 minted = 0;
        if (pending > 0) {
            minted = _safeRewardMint(msg.sender, pending);
        }

        emit Harvest(msg.sender, _pid, minted);
    }

    /// @notice Withdraws all staked LP tokens immediately while forfeiting pending rewards.
    function emergencyWithdraw(uint256 _pid) external nonReentrant {
        require(_pid < poolInfo.length, "MasterChef: invalid pid");
        PoolInfo storage pool = poolInfo[_pid];
        UserInfo storage user = userInfo[_pid][msg.sender];

        updatePool(_pid);

        uint256 amount = user.amount;
        user.amount = 0;
        user.rewardDebt = 0;
        if (amount > 0) {
            pool.totalStaked -= amount;
            pool.lpToken.safeTransfer(msg.sender, amount);
        }

        emit EmergencyWithdraw(msg.sender, _pid, amount);
    }

    /// @dev Caps minting to remaining supply so reaching RewardToken cap never bricks withdrawals.
    function _safeRewardMint(address _to, uint256 _amount) internal returns (uint256) {
        if (_amount == 0) {
            return 0;
        }
        uint256 remaining = rewardToken.cap() - rewardToken.totalSupply();
        uint256 toMint = _amount > remaining ? remaining : _amount;
        if (toMint > 0) {
            rewardToken.mint(_to, toMint);
        }
        return toMint;
    }
}
