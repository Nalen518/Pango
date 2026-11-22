// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {PangoGuard} from "../src/PangoGuard.sol";
import {PangoGuardBase} from "./PangoGuardBase.t.sol";

/// SRD §8: caps and band math hold for random amounts and prices (1,000 runs each, foundry.toml).
contract PangoGuardFuzzTest is PangoGuardBase {
    function setUp() public override {
        super.setUp();
        // lift the limits these properties do not test
        PangoGuard.StockConfig memory c = _cfg(address(nvdaFeed));
        c.maxShares = type(uint256).max;
        vm.prank(rina);
        guard.configureStock(address(nvda), c);
        usdc.mint(rina, 10_000e6);
    }

    /// Reverts with ExceedsPerTradeCap exactly when usdcIn > cap.
    function testFuzz_perTradeCap(uint256 usdcIn, uint256 cap) public {
        cap = bound(cap, 1e6, 300e6);
        usdcIn = bound(usdcIn, 1, 300e6);
        vm.prank(rina);
        guard.setMandate(cap, type(uint128).max, 0);
        vm.prank(agent);
        if (usdcIn > cap) {
            vm.expectRevert(abi.encodeWithSelector(PangoGuard.ExceedsPerTradeCap.selector, usdcIn, cap));
        }
        guard.buy(usdcPerm, address(nvda), usdcIn);
    }

    /// The second buy of the day reverts with ExceedsDailyCap exactly when a + b > cap.
    function testFuzz_dailyCap(uint256 a, uint256 b, uint256 cap) public {
        cap = bound(cap, 2e6, 250e6);
        a = bound(a, 1e6, cap);
        b = bound(b, 1e6, 100e6);
        vm.prank(rina);
        guard.setMandate(type(uint128).max, cap, 0);
        _buy(address(nvda), a);
        assertEq(guard.spentToday(rina), a);
        vm.prank(agent);
        if (a + b > cap) vm.expectRevert(abi.encodeWithSelector(PangoGuard.ExceedsDailyCap.selector, a + b, cap));
        guard.buy(usdcPerm, address(nvda), b);
    }

    /// Buy: the pool premium decides the result against the band in force (fresh or stale by feed age).
    /// premium > band → AboveFairValue; premium < band (1 bp slack for rounding) → passes and pays ≤ maxPrice.
    function testFuzz_buyBand(int256 premium, uint16 band, uint16 staleBand, uint256 age, uint256 price8, uint256 usdcIn)
        public
    {
        band = uint16(bound(band, 1, 1000));
        staleBand = uint16(bound(staleBand, 1, band));
        premium = bound(premium, -900, 900);
        age = bound(age, 0, 72 hours);
        price8 = bound(price8, 1e8, 1e12); // $1 to $10,000 per share
        usdcIn = bound(usdcIn, 1e6, 100e6);

        _setBand(band, staleBand);
        nvdaFeed.setAnswerAt(int256(price8), block.timestamp - age);
        swap.setPrice(address(nvda), price8);
        swap.setPremiumBps(premium);

        uint256 eff = age > 26 hours ? staleBand : band;
        uint256 maxPrice = price8 * 1e10 * (10_000 + eff) / 10_000;
        (bytes4 sel, uint256 previewMax,) = guard.previewBuy(rina, address(nvda), usdcIn);
        assertEq(previewMax, maxPrice);

        if (premium > int256(eff)) {
            assertEq(sel, PangoGuard.AboveFairValue.selector);
            vm.prank(agent);
            vm.expectPartialRevert(PangoGuard.AboveFairValue.selector);
            guard.buy(usdcPerm, address(nvda), usdcIn);
        } else if (premium < int256(eff)) {
            assertEq(sel, bytes4(0));
            uint256 before = nvda.balanceOfUI(rina);
            _buy(address(nvda), usdcIn);
            uint256 got = nvda.balanceOfUI(rina) - before;
            assertLe(_price18(usdcIn, got, 18), maxPrice, "paid within band");
            _guardHoldsNothing();
        }
    }

    /// Sell mirror: discount beyond the band → BelowFairValue; inside → passes and receives ≥ minPrice.
    function testFuzz_sellBand(int256 premium, uint16 band, uint256 age, uint256 price8, uint256 rawIn) public {
        band = uint16(bound(band, 1, 1000));
        premium = bound(premium, -900, 900);
        age = bound(age, 0, 72 hours);
        price8 = bound(price8, 10e8, 1e12); // ≥ $10 so 0.1 share is ≥ 1 USDC and rounding stays far below 1 bp
        rawIn = bound(rawIn, 0.1e18, 0.5e18);

        _setBand(band, band);
        vm.prank(rina);
        guard.setMandate(100e6, 250e6, type(uint128).max);
        nvda.mint(rina, 1e18);
        nvdaFeed.setAnswerAt(int256(price8), block.timestamp - age);
        swap.setPrice(address(nvda), price8);
        swap.setPremiumBps(premium);
        uint256 minPrice = price8 * 1e10 * (10_000 - uint256(band)) / 10_000;

        if (premium < -int256(uint256(band))) {
            vm.prank(agent);
            vm.expectPartialRevert(PangoGuard.BelowFairValue.selector);
            guard.sell(nvdaPerm, address(nvda), rawIn);
        } else if (premium > -int256(uint256(band))) {
            uint256 out = _sell(nvdaPerm, rawIn);
            assertGe(_price18(out, rawIn, 18), minPrice, "received within band");
            _guardHoldsNothing();
        }
    }

    function _setBand(uint16 band, uint16 staleBand) internal {
        PangoGuard.StockConfig memory c = _cfg(address(nvdaFeed));
        c.maxShares = type(uint256).max;
        c.bandBps = band;
        c.staleBandBps = staleBand;
        vm.prank(rina);
        guard.configureStock(address(nvda), c);
    }
}
