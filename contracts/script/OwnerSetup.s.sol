// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {PangoGuard} from "../src/PangoGuard.sol";
import {ISpendPermissionManager} from "../src/interfaces/ISpendPermissionManager.sol";
import {PangoScript} from "./PangoScript.sol";

/// base-anvil ONLY: does what Rina does in the web app (US-01, US-02) with a plain key, so the scenarios can run
/// without a Base Account: agent, mandate 100 / 250 / 150, both stocks, bounds 10 to 40 %, tolerance 2 pp and
/// trigger 5 pp, cooldown 60 s, and the spend permissions (300 tUSDC a day, 0.5 tNVDA, 0.5 tAAPL) against the local
/// manager. start = 0 so a permission can be rebuilt from its fields alone. Needs OWNER_PRIVATE_KEY (an anvil dev key) and AGENT_ADDRESS.
contract OwnerSetup is PangoScript {
    function run() external {
        _requireLocal();
        _requireTestnet();
        Deployment memory d = _load();
        address agent = vm.envAddress("AGENT_ADDRESS");
        uint256 key = vm.envUint("OWNER_PRIVATE_KEY");
        address owner = vm.addr(key);

        vm.startBroadcast(key);
        d.guard.setAgent(agent);
        d.guard.setMandate(100e6, 250e6, 150e6);
        d.guard.configureStock(address(d.nvda), _cfg(address(d.nvdaFeed)));
        d.guard.configureStock(address(d.aapl), _cfg(address(d.aaplFeed)));
        d.guard.setWeightBounds(address(d.nvda), 1000, 4000);
        d.guard.setWeightBounds(address(d.aapl), 1000, 4000);
        d.guard.setTolerance(200, 500);
        d.guard.setTargetsCooldown(60);
        // local stand-in for the smart wallet's own approve (the real manager does this through the wallet)
        d.usdc.approve(d.spm, type(uint256).max);
        d.nvda.approve(d.spm, type(uint256).max);
        d.aapl.approve(d.spm, type(uint256).max);
        _approve(d, owner, address(d.usdc), 300e6);
        _approve(d, owner, address(d.nvda), 0.5e18);
        _approve(d, owner, address(d.aapl), 0.5e18);
        vm.stopBroadcast();
    }

    function _cfg(address feed) internal pure returns (PangoGuard.StockConfig memory) {
        return PangoGuard.StockConfig(true, feed, 100, 25, 26 hours, 72 hours, 1.5e18, 1 hours);
    }

    function _approve(Deployment memory d, address owner, address token, uint160 allowance) internal {
        ISpendPermissionManager.SpendPermission memory p = ISpendPermissionManager.SpendPermission(
            owner, address(d.guard), token, allowance, 1 days, 0, type(uint48).max, 0, ""
        );
        ISpendPermissionManager(d.spm).approve(p);
    }
}
