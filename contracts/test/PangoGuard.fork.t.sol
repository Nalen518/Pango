// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Test, console2} from "forge-std/Test.sol";
import {StdPrecompiles} from "base-std/StdPrecompiles.sol";
import {IB20Factory} from "base-std/interfaces/IB20Factory.sol";
import {IB20Asset} from "base-std/interfaces/IB20Asset.sol";
import {B20FactoryLib} from "base-std/lib/B20FactoryLib.sol";
import {PangoGuard} from "../src/PangoGuard.sol";
import {ISpendPermissionManager} from "../src/interfaces/ISpendPermissionManager.sol";
import {TUSDC} from "../src/testnet/TUSDC.sol";
import {MockAggregatorV3} from "../src/testnet/MockAggregatorV3.sol";
import {StockSwap} from "../src/testnet/StockSwap.sol";

interface ISmartWalletFactory {
    function createAccount(bytes[] calldata owners, uint256 nonce) external payable returns (address);
}

/// The real thing, on a Base Sepolia fork (nothing broadcast): Coinbase's SpendPermissionManager and a real Coinbase
/// Smart Wallet owned by [rina, manager], as in spike S6. Skipped (reported as skipped, never as passed) when no RPC
/// answers. Run with --isolate for per-transaction gas:
///   base-forge test --match-path test/PangoGuard.fork.t.sol --isolate -vv
contract PangoGuardForkTest is Test {
    ISpendPermissionManager constant SPM = ISpendPermissionManager(0xf85210B21cC50302F477BA56686d2019dC9b67Ad);
    ISmartWalletFactory constant WALLET_FACTORY = ISmartWalletFactory(0x0BA5ED0c6AA8c49038F819E587E2633c4A9F428a);

    address rinaKey = makeAddr("rinaKey");
    address agent = makeAddr("agent");
    address wallet;
    TUSDC usdc;
    IB20Asset nvda;
    IB20Asset aapl;
    MockAggregatorV3 nvdaFeed;
    MockAggregatorV3 aaplFeed;
    StockSwap swap;
    PangoGuard guard;
    ISpendPermissionManager.SpendPermission usdcPerm;
    ISpendPermissionManager.SpendPermission nvdaPerm;

    function setUp() public {
        string memory rpc = vm.envOr("BASE_SEPOLIA_RPC_URL", string("https://sepolia.base.org"));
        try vm.createSelectFork(rpc) {}
        catch {
            vm.skip(true);
        }
        assertEq(block.chainid, 84532, "Base Sepolia fork only");
        assertGt(address(SPM).code.length, 0, "SpendPermissionManager missing");

        bytes[] memory owners = new bytes[](2);
        owners[0] = abi.encode(rinaKey);
        owners[1] = abi.encode(address(SPM)); // the manager must own the wallet to move its tokens
        wallet = WALLET_FACTORY.createAccount(owners, uint256(keccak256("pango-guard-fork")));

        usdc = new TUSDC(address(this));
        nvda = _stock("tNVDA");
        aapl = _stock("tAAPL");
        nvdaFeed = new MockAggregatorV3(address(this), "Pango test tNVDA / USD");
        aaplFeed = new MockAggregatorV3(address(this), "Pango test tAAPL / USD");
        nvdaFeed.setAnswer(182_40000000);
        aaplFeed.setAnswer(231_10000000);
        swap = new StockSwap(address(this), address(usdc));
        swap.setPrice(address(nvda), 182_40000000);
        swap.setPrice(address(aapl), 231_10000000);
        usdc.mint(address(swap), 100_000e6);
        nvda.mint(address(swap), 1_000e18);
        aapl.mint(address(swap), 1_000e18);
        guard = new PangoGuard(address(this), address(usdc), address(swap), address(SPM));

        // Rina's day-2 wallet (SAMPLE-DATA): 150 tUSDC, 0.9594 tNVDA, 0.7572 tAAPL
        usdc.mint(wallet, 150e6);
        nvda.mint(wallet, 0.9594e18);
        aapl.mint(wallet, 0.7572e18);

        vm.startPrank(wallet);
        guard.setAgent(agent);
        guard.setMandate(100e6, 250e6, 150e6);
        guard.configureStock(address(nvda), _cfg(address(nvdaFeed)));
        guard.configureStock(address(aapl), _cfg(address(aaplFeed)));
        guard.setWeightBounds(address(nvda), 1000, 4000);
        guard.setWeightBounds(address(aapl), 1000, 4000);
        guard.setTolerance(200, 500);
        usdcPerm = _perm(address(usdc), 300e6);
        nvdaPerm = _perm(address(nvda), 0.5e18);
        assertTrue(SPM.approve(usdcPerm)); // the app does this with a signature + approveWithSignature
        assertTrue(SPM.approve(nvdaPerm));
        vm.stopPrank();

        address[] memory t = new address[](2);
        uint16[] memory w = new uint16[](2);
        (t[0], t[1], w[0], w[1]) = (address(nvda), address(aapl), 3500, 3500);
        vm.prank(agent);
        guard.setTargets(wallet, t, w, keccak256("report")); // targets on: the full check path runs
    }

    function _stock(string memory symbol) internal returns (IB20Asset) {
        bytes[] memory init = new bytes[](1);
        init[0] = B20FactoryLib.encodeGrantRole(keccak256("MINT_ROLE"), address(this));
        return IB20Asset(
            StdPrecompiles.B20_FACTORY.createB20(
                IB20Factory.B20Variant.ASSET,
                keccak256(abi.encode("pango-guard-fork", symbol, block.number)),
                B20FactoryLib.encodeAssetCreateParams(symbol, symbol, address(this), 18),
                init
            )
        );
    }

    function _cfg(address feed) internal pure returns (PangoGuard.StockConfig memory) {
        return PangoGuard.StockConfig(true, feed, 100, 25, 26 hours, 72 hours, 1.5e18, 1 hours);
    }

    function _perm(address token, uint160 allowance) internal view returns (ISpendPermissionManager.SpendPermission memory) {
        return ISpendPermissionManager.SpendPermission(
            wallet, address(guard), token, allowance, 1 days, uint48(block.timestamp), type(uint48).max, 0, ""
        );
    }

    function _guardHoldsNothing() internal view {
        assertEq(usdc.balanceOf(address(guard)), 0);
        assertEq(nvda.balanceOf(address(guard)), 0);
        assertEq(aapl.balanceOf(address(guard)), 0);
    }

    function test_fork_buy_realManager_gas() public {
        vm.prank(agent);
        uint256 g = gasleft();
        guard.buy(usdcPerm, address(nvda), 5e6);
        console2.log("gas: guarded buy, real manager + smart wallet, 2 stocks, targets on:", g - gasleft());
        assertEq(usdc.balanceOf(wallet), 145e6);
        _guardHoldsNothing();
    }

    function test_fork_sell_realManager_gas() public {
        vm.prank(agent);
        uint256 g = gasleft();
        guard.sell(nvdaPerm, address(nvda), 0.02e18);
        console2.log("gas: guarded sell, real manager + smart wallet:", g - gasleft());
        _guardHoldsNothing();
    }

    function test_fork_AboveFairValue_revertGas() public {
        swap.setPremiumBps(400);
        vm.prank(agent);
        uint256 g = gasleft();
        try guard.buy(usdcPerm, address(nvda), 5e6) {
            fail("should revert");
        } catch (bytes memory r) {
            console2.log("gas: AboveFairValue revert after the pull and swap:", g - gasleft());
            assertEq(bytes4(r), PangoGuard.AboveFairValue.selector);
        }
        assertEq(usdc.balanceOf(wallet), 150e6, "nothing moved");
    }

    function test_fork_revoked_UnauthorizedSpendPermission() public {
        vm.prank(wallet);
        SPM.revoke(usdcPerm);
        vm.prank(agent);
        vm.expectRevert(ISpendPermissionManager.UnauthorizedSpendPermission.selector);
        guard.buy(usdcPerm, address(nvda), 5e6);
    }

    function test_fork_ExceededSpendPermission() public {
        ISpendPermissionManager.SpendPermission memory small = _perm(address(usdc), 4e6);
        small.salt = 1;
        vm.prank(wallet);
        SPM.approve(small);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ISpendPermissionManager.ExceededSpendPermission.selector, 5e6, 4e6));
        guard.buy(small, address(nvda), 5e6);
    }
}
