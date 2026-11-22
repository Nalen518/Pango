// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {PangoScript} from "./PangoScript.sol";

/// Seeds the demo to docs/design/SAMPLE-DATA.md (SRD section 7 runbook step 4): feeds and StockSwap at NVDA 182.40
/// and AAPL 231.10, swap stocked, and OWNER_ADDRESS holds 500 tUSDC and no stock. No targets are committed (D22), so
/// AT-02 ("Buy $20 of tNVDA") passes. The owner's guard setup and permissions are signed in the web app on Sepolia
/// (OwnerSetup.s.sol does it for base-anvil only). Re-running resets prices and premium and tops the owner up to 500.
contract Seed is PangoScript {
    int256 constant NVDA_8 = 182_40000000;
    int256 constant AAPL_8 = 231_10000000;

    function run() external {
        _requireTestnet();
        Deployment memory d = _load();
        address owner = vm.envAddress("OWNER_ADDRESS");
        uint256 key = vm.envUint("DEPLOYER_PRIVATE_KEY");

        vm.startBroadcast(key);
        d.nvdaFeed.setAnswer(NVDA_8);
        d.aaplFeed.setAnswer(AAPL_8);
        d.swap.setPrice(address(d.nvda), uint256(NVDA_8));
        d.swap.setPrice(address(d.aapl), uint256(AAPL_8));
        d.swap.setPremiumBps(0);
        // the pool's inventory: enough for the whole demo, topped up only when low
        if (d.usdc.balanceOf(address(d.swap)) < 100_000e6) d.usdc.mint(address(d.swap), 1_000_000e6);
        if (d.nvda.balanceOf(address(d.swap)) < 1_000e18) d.nvda.mint(address(d.swap), 10_000e18);
        if (d.aapl.balanceOf(address(d.swap)) < 1_000e18) d.aapl.mint(address(d.swap), 10_000e18);
        uint256 have = d.usdc.balanceOf(owner);
        if (have < 500e6) d.usdc.mint(owner, 500e6 - have);
        vm.stopBroadcast();
    }
}
