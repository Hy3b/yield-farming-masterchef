// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Capped.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/// @title RewardToken
/// @notice Capped ERC20 reward token minted by MasterChef for yield farmers.
contract RewardToken is ERC20, ERC20Capped, Ownable {
    constructor(uint256 cap_)
        ERC20("Farm Token", "FARM")
        ERC20Capped(cap_)
        Ownable(msg.sender)
    {}

    /// @notice Mints reward tokens up to the supply cap; restricted to owner (MasterChef).
    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value)
        internal
        override(ERC20, ERC20Capped)
    {
        super._update(from, to, value);
    }
}
