// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {StdPrecompiles} from "base-std/StdPrecompiles.sol";
import {IB20Factory} from "base-std/interfaces/IB20Factory.sol";
import {IB20Asset} from "base-std/interfaces/IB20Asset.sol";
import {B20FactoryLib} from "base-std/lib/B20FactoryLib.sol";
import {PangoGuard} from "../src/PangoGuard.sol";
import {TUSDC} from "../src/testnet/TUSDC.sol";
import {MockAggregatorV3} from "../src/testnet/MockAggregatorV3.sol";
import {StockSwap} from "../src/testnet/StockSwap.sol";
import {LocalSpendPermissionManager} from "../src/testnet/LocalSpendPermissionManager.sol";
import {PangoScript} from "./PangoScript.sol";

/// Deploys tUSDC, the test stocks (B20 factory), feeds, StockSwap and PangoGuard (SRD section 7 runbook step 3) and
/// writes deployments/<chainId>.json. Guards: chain id 84532 or 31337 only, and the B20_ASSET feature must be active.
///
///   base-anvil:   DEPLOYER_PRIVATE_KEY=<anvil key 0> base-forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
///   Base Sepolia: same with BASE_SEPOLIA_RPC_URL and the funded deployer key. Ask Nalen518 first (CLAUDE.md).
contract Deploy is PangoScript {
    address constant SPM_BASE = 0xf85210B21cC50302F477BA56686d2019dC9b67Ad; // Coinbase, real, on Sepolia and mainnet

    function run() external {
        _requireTestnet();
        uint256 key = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer = vm.addr(key);

        Deployment memory d;
        vm.startBroadcast(key);

        d.usdc = new TUSDC(deployer);
        d.nvda = _stock("Pango Test NVDA - not NVIDIA stock", "tNVDA", deployer);
        d.aapl = _stock("Pango Test AAPL - not Apple stock", "tAAPL", deployer);
        d.nvdaFeed = new MockAggregatorV3(deployer, "Pango test tNVDA / USD");
        d.aaplFeed = new MockAggregatorV3(deployer, "Pango test tAAPL / USD");
        d.swap = new StockSwap(deployer, address(d.usdc));

        if (block.chainid == 31337) {
            // Coinbase's manager only exists on Sepolia and mainnet; locally we deploy a stand-in with the same rules
            d.spm = address(new LocalSpendPermissionManager());
        } else {
            require(SPM_BASE.code.length > 0, "SpendPermissionManager missing");
            d.spm = SPM_BASE;
        }
        d.guard = new PangoGuard(deployer, address(d.usdc), address(d.swap), d.spm);

        vm.stopBroadcast();
        _save(d);
    }

    /// 18-decimal B20 asset, all policy slots left at 0 (always allow), deployer holds mint and operator roles.
    function _stock(string memory name, string memory symbol, address deployer) internal returns (IB20Asset) {
        bytes[] memory roles = B20FactoryLib.buildRoleGrants(
            B20FactoryLib.B20AssetRoleHolders({
                minter: deployer,
                burner: address(0),
                burnBlocker: address(0),
                pauser: address(0),
                unpauser: address(0),
                metadataAdmin: address(0),
                operator: deployer
            })
        );
        return IB20Asset(
            StdPrecompiles.B20_FACTORY.createB20(
                IB20Factory.B20Variant.ASSET,
                keccak256(abi.encode("pango", symbol, block.chainid)),
                B20FactoryLib.encodeAssetCreateParams(name, symbol, deployer, 18),
                roles
            )
        );
    }
}
