// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {StdPrecompiles} from "base-std/StdPrecompiles.sol";
import {IB20Factory} from "base-std/interfaces/IB20Factory.sol";
import {IB20Asset} from "base-std/interfaces/IB20Asset.sol";
import {B20FactoryLib} from "base-std/lib/B20FactoryLib.sol";
import {PangoGuard} from "../src/PangoGuard.sol";
import {ISpendPermissionManager} from "../src/interfaces/ISpendPermissionManager.sol";
import {TUSDC} from "../src/testnet/TUSDC.sol";
import {MockAggregatorV3} from "../src/testnet/MockAggregatorV3.sol";
import {StockSwap} from "../src/testnet/StockSwap.sol";
import {LocalSpendPermissionManager} from "../src/testnet/LocalSpendPermissionManager.sol";

/// Shared fixture, seeded to docs/design/SAMPLE-DATA.md: Rina's account with 500 tUSDC, mandate 100 / 250 / 150,
/// band 1% fresh / 0.25% stale, tNVDA 182.40 and tAAPL 231.10, share cap 1.5, tolerance 2 pp, cooldown 60 s.
/// Tokens are real B20 precompile tokens (base-forge), so every test also checks the B20 interface we rely on.
abstract contract PangoGuardBase is Test {
    bytes32 constant B20_ASSET_FEATURE = 0xcdcc772fe4cbdb1029f822861176d09e646db96723d4c1e82ddfdeb8163ef54c;
    uint256 constant START = 1795216200; // §4.3 example feedUpdatedAt, a Thursday
    int256 constant NVDA_8 = 182_40000000;
    int256 constant AAPL_8 = 231_10000000;

    address admin = makeAddr("admin");
    address rina = makeAddr("rina"); // stands in for Rina's Base Account
    address agent = makeAddr("agent");
    address bob = makeAddr("bob"); // second account ("someone else's money")
    address bobAgent = makeAddr("bobAgent");

    TUSDC usdc;
    IB20Asset nvda;
    IB20Asset aapl;
    MockAggregatorV3 nvdaFeed;
    MockAggregatorV3 aaplFeed;
    StockSwap swap;
    LocalSpendPermissionManager spm;
    PangoGuard guard;

    ISpendPermissionManager.SpendPermission usdcPerm;
    ISpendPermissionManager.SpendPermission nvdaPerm;
    ISpendPermissionManager.SpendPermission aaplPerm;

    function setUp() public virtual {
        // a green run on missing precompiles would prove nothing
        assertTrue(StdPrecompiles.ACTIVATION_REGISTRY.isActivated(B20_ASSET_FEATURE), "B20 asset feature not active");
        vm.warp(START);

        usdc = new TUSDC(address(this));
        nvda = _newStock("tNVDA", 18);
        aapl = _newStock("tAAPL", 18);
        nvdaFeed = new MockAggregatorV3(address(this), "Pango test tNVDA / USD");
        aaplFeed = new MockAggregatorV3(address(this), "Pango test tAAPL / USD");
        nvdaFeed.setAnswer(NVDA_8);
        aaplFeed.setAnswer(AAPL_8);

        swap = _newSwap();
        spm = new LocalSpendPermissionManager();
        guard = new PangoGuard(admin, address(usdc), address(swap), address(spm));

        usdc.mint(rina, 500e6);
        _configureAccount(rina, agent);

        usdcPerm = _perm(rina, address(usdc), 300e6);
        nvdaPerm = _perm(rina, address(nvda), 0.5e18);
        aaplPerm = _perm(rina, address(aapl), 0.5e18);
        _grant(usdcPerm);
        _grant(nvdaPerm);
        _grant(aaplPerm);
    }

    // ---------------------------------------------------------------- builders

    function _newStock(string memory symbol, uint8 dec) internal returns (IB20Asset) {
        bytes[] memory roles = B20FactoryLib.buildRoleGrants(
            B20FactoryLib.B20AssetRoleHolders({
                minter: address(this),
                burner: address(0),
                burnBlocker: address(0),
                pauser: address(0),
                unpauser: address(0),
                metadataAdmin: address(0),
                operator: address(this)
            })
        );
        return IB20Asset(
            StdPrecompiles.B20_FACTORY.createB20(
                IB20Factory.B20Variant.ASSET,
                keccak256(abi.encode("pango-test", symbol, dec)),
                B20FactoryLib.encodeAssetCreateParams(string.concat("Pango Test ", symbol), symbol, address(this), dec),
                roles
            )
        );
    }

    /// A router stocked with inventory, priced at the feeds (SetFair).
    function _newSwap() internal returns (StockSwap s) {
        s = new StockSwap(address(this), address(usdc));
        _stock(address(s));
    }

    function _stock(address router) internal {
        StockSwap(router).setPrice(address(nvda), uint256(NVDA_8));
        StockSwap(router).setPrice(address(aapl), uint256(AAPL_8));
        usdc.mint(router, 1_000_000e6);
        nvda.mint(router, 10_000e18);
        aapl.mint(router, 10_000e18);
    }

    function _cfg(address feed) internal pure returns (PangoGuard.StockConfig memory) {
        return PangoGuard.StockConfig({
            allowed: true,
            feed: feed,
            bandBps: 100,
            staleBandBps: 25,
            maxStaleness: 26 hours,
            hardStaleLimit: 72 hours,
            maxShares: 1.5e18,
            corporateActionWindow: 1 hours
        });
    }

    function _configureAccount(address account, address agent_) internal {
        vm.startPrank(account);
        guard.setAgent(agent_);
        guard.setMandate(100e6, 250e6, 150e6);
        guard.configureStock(address(nvda), _cfg(address(nvdaFeed)));
        guard.configureStock(address(aapl), _cfg(address(aaplFeed)));
        guard.setWeightBounds(address(nvda), 1000, 4000);
        guard.setWeightBounds(address(aapl), 1000, 4000);
        guard.setTolerance(200, 500);
        guard.setTargetsCooldown(60);
        // the mock manager pulls with transferFrom; the real one gets this from the smart wallet itself
        usdc.approve(address(spm), type(uint256).max);
        nvda.approve(address(spm), type(uint256).max);
        aapl.approve(address(spm), type(uint256).max);
        vm.stopPrank();
    }

    function _perm(address account, address token, uint160 allowance)
        internal
        view
        returns (ISpendPermissionManager.SpendPermission memory)
    {
        return ISpendPermissionManager.SpendPermission({
            account: account,
            spender: address(guard),
            token: token,
            allowance: allowance,
            period: 1 days,
            start: uint48(block.timestamp),
            end: type(uint48).max,
            salt: 0,
            extraData: ""
        });
    }

    function _grant(ISpendPermissionManager.SpendPermission memory p) internal {
        vm.prank(p.account);
        spm.approve(p);
    }

    // ---------------------------------------------------------------- actions

    function _buy(address token, uint256 usdcIn) internal returns (uint256) {
        vm.prank(agent);
        return guard.buy(usdcPerm, token, usdcIn);
    }

    function _sell(ISpendPermissionManager.SpendPermission memory p, uint256 rawIn) internal returns (uint256) {
        vm.prank(agent);
        return guard.sell(p, p.token, rawIn);
    }

    /// Targets 35 / 35 (SAMPLE-DATA), so the target check runs on every trade.
    function _setTargets(uint16 nvdaBps, uint16 aaplBps) internal {
        address[] memory t = new address[](2);
        uint16[] memory w = new uint16[](2);
        (t[0], t[1], w[0], w[1]) = (address(nvda), address(aapl), nvdaBps, aaplBps);
        vm.prank(agent);
        guard.setTargets(rina, t, w, keccak256("report"));
    }

    /// Gives Rina the SAMPLE-DATA day-2 wallet: 150 tUSDC, 0.9594 tNVDA, 0.7572 tAAPL (≈ 35 / 35 / 30).
    function _seedDay2() internal {
        vm.prank(rina);
        usdc.transfer(address(0xdead), 350e6);
        nvda.mint(rina, 0.9594e18);
        aapl.mint(rina, 0.7572e18);
    }

    function _guardHoldsNothing() internal view {
        assertEq(usdc.balanceOf(address(guard)), 0, "guard holds tUSDC");
        assertEq(nvda.balanceOf(address(guard)), 0, "guard holds tNVDA");
        assertEq(aapl.balanceOf(address(guard)), 0, "guard holds tAAPL");
    }

    /// 18-dec paid price exactly as the guard computes it.
    function _price18(uint256 usdc6, uint256 shares, uint8 dec) internal pure returns (uint256) {
        return usdc6 * 1e12 * (10 ** dec) / shares;
    }

    function _selector(bytes memory revertData) internal pure returns (bytes4 s) {
        if (revertData.length < 4) return bytes4(0);
        assembly {
            s := mload(add(revertData, 32))
        }
    }
}
