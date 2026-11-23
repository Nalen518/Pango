// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Script} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {StdPrecompiles} from "base-std/StdPrecompiles.sol";
import {IB20Asset} from "base-std/interfaces/IB20Asset.sol";
import {PangoGuard} from "../src/PangoGuard.sol";
import {TUSDC} from "../src/testnet/TUSDC.sol";
import {MockAggregatorV3} from "../src/testnet/MockAggregatorV3.sol";
import {StockSwap} from "../src/testnet/StockSwap.sol";

/// Shared by every script: chain guard and the deployment file (deployments/<chainId>.json).
abstract contract PangoScript is Script {
    bytes32 internal constant B20_ASSET_FEATURE = 0xcdcc772fe4cbdb1029f822861176d09e646db96723d4c1e82ddfdeb8163ef54c;

    struct Deployment {
        TUSDC usdc;
        IB20Asset nvda;
        IB20Asset aapl;
        MockAggregatorV3 nvdaFeed;
        MockAggregatorV3 aaplFeed;
        StockSwap swap;
        PangoGuard guard;
        address spm;
    }

    /// Testnet only (CLAUDE.md): Base Sepolia or a local base-anvil. Never mainnet.
    function _requireTestnet() internal view {
        require(block.chainid == 84532 || block.chainid == 31337, "PangoScript: testnet only (84532 or 31337)");
        // a green run on missing precompiles proves nothing
        require(StdPrecompiles.ACTIVATION_REGISTRY.isActivated(B20_ASSET_FEATURE), "PangoScript: B20_ASSET not active");
    }

    function _requireLocal() internal view {
        require(block.chainid == 31337, "PangoScript: base-anvil only");
    }

    function _path() internal view returns (string memory) {
        return string.concat(vm.projectRoot(), "/deployments/", vm.toString(block.chainid), ".json");
    }

    function _load() internal view returns (Deployment memory d) {
        string memory j = vm.readFile(_path());
        d.usdc = TUSDC(vm.parseJsonAddress(j, ".tUSDC"));
        d.nvda = IB20Asset(vm.parseJsonAddress(j, ".tNVDA"));
        d.aapl = IB20Asset(vm.parseJsonAddress(j, ".tAAPL"));
        d.nvdaFeed = MockAggregatorV3(vm.parseJsonAddress(j, ".feedNVDA"));
        d.aaplFeed = MockAggregatorV3(vm.parseJsonAddress(j, ".feedAAPL"));
        d.swap = StockSwap(vm.parseJsonAddress(j, ".swap"));
        d.guard = PangoGuard(vm.parseJsonAddress(j, ".guard"));
        d.spm = vm.parseJsonAddress(j, ".spendPermissionManager");
    }

    /// The key that moves the demo levers (feeds, StockSwap, test stocks). On a hosted agent this is the ONLY key that
    /// should be on the server: it can change prices but not the guard's router. Falls back to the deployer key.
    function _operatorKey() internal view returns (uint256) {
        return vm.envExists("OPERATOR_PRIVATE_KEY") ? vm.envUint("OPERATOR_PRIVATE_KEY") : vm.envUint("DEPLOYER_PRIVATE_KEY");
    }

    function _save(Deployment memory d) internal {
        // a dry run (no --broadcast) must not overwrite the address book with contracts that were never deployed
        if (!vm.isContext(VmSafe.ForgeContext.ScriptBroadcast) && !vm.isContext(VmSafe.ForgeContext.ScriptResume)) return;
        string memory k = "deployment";
        vm.serializeAddress(k, "tUSDC", address(d.usdc));
        vm.serializeAddress(k, "tNVDA", address(d.nvda));
        vm.serializeAddress(k, "tAAPL", address(d.aapl));
        vm.serializeAddress(k, "feedNVDA", address(d.nvdaFeed));
        vm.serializeAddress(k, "feedAAPL", address(d.aaplFeed));
        vm.serializeAddress(k, "swap", address(d.swap));
        vm.serializeAddress(k, "guard", address(d.guard));
        string memory out = vm.serializeAddress(k, "spendPermissionManager", d.spm);
        vm.writeJson(out, _path());
    }
}
