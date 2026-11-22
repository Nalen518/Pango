// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// Test USDC for the Pango demo (API-CONTRACT §3.1). 6 decimals; only the deployer mints, so balances on the
/// public demo stay meaningful.
contract TUSDC is ERC20, Ownable {
    constructor(address owner_) ERC20("Pango Test USDC", "tUSDC") Ownable(owner_) {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}
