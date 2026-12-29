// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title MockLPToken
/// @notice Test/simulation only — unrestricted public mint; do NOT use in production.
contract MockLPToken is ERC20 {
    constructor(string memory name_, string memory symbol_) ERC20(name_, symbol_) {}

    /// @notice Mints mock LP tokens for testing and local faucet usage.
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
