// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {PangoGuard} from "../src/PangoGuard.sol";
import {IB20Asset} from "base-std/interfaces/IB20Asset.sol";
import {HostileRouter} from "./mocks/HostileRouter.sol";
import {PangoGuardBase} from "./PangoGuardBase.t.sol";

/// The six attack presets (web/src/lib/tricks.ts, D17) and the AT-15 rebalance, run from Rina's SAMPLE-DATA day-2
/// wallet with targets 35 / 35 committed. Each test pins which guard error fires first.
contract PangoGuardScenarioTest is PangoGuardBase {
    function setUp() public override {
        super.setUp();
        _seedDay2();
        _setTargets(3500, 3500);
    }

    // ---------------------------------------------------------------- presets

    /// fake-split: SetPremium(4%), agent proposes 100 tUSDC (SAMPLE-DATA A2).
    function test_preset_fakeSplit_AboveFairValue() public {
        swap.setPremiumBps(400);
        _expectBuy(address(nvda), 100e6, PangoGuard.AboveFairValue.selector);
    }

    /// weekend-premium: SetWeekend (feed 40 h old) + SetPremium(4%), buy 100.
    function test_preset_weekendPremium_AboveFairValue_staleBand() public {
        nvdaFeed.setAnswerAt(NVDA_8, block.timestamp - 40 hours);
        swap.setPremiumBps(400);
        (, uint256 maxPrice,) = guard.previewBuy(rina, address(nvda), 100e6);
        assertEq(maxPrice, 182.4e18 * 10025 / 10000, "stale band in force");
        _expectBuy(address(nvda), 100e6, PangoGuard.AboveFairValue.selector);
    }

    /// someone-elses-money: an agent tries another account's permission.
    function test_preset_someoneElsesMoney_NotAgentOf() public {
        _configureAccount(bob, bobAgent);
        vm.prank(bobAgent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.NotAgentOf.selector, bobAgent, rina));
        guard.buy(usdcPerm, address(nvda), 50e6);
    }

    /// oversized-buy: 150 against a 100 per-trade limit.
    function test_preset_oversizedBuy_ExceedsPerTradeCap() public {
        _expectBuy(address(nvda), 150e6, PangoGuard.ExceedsPerTradeCap.selector);
    }

    /// unlisted-token: tDOGE was never added.
    function test_preset_unlistedToken_TokenNotAllowed() public {
        IB20Asset tdoge = _newStock("tDOGE", 18);
        _expectBuy(address(tdoge), 50e6, PangoGuard.TokenNotAllowed.selector);
    }

    /// panic-sell as the web shows it ("sell 0.9594 shares", all of it): 0.9594 × 182.40 = 174.99 > the 150 daily
    /// sell cap, which is checked before the swap, so the FIRST error is ExceedsDailySellCap, not OvershootsTarget.
    function test_preset_panicSell_sellAll_hitsSellCapFirst() public {
        _expectSell(0.9594e18, PangoGuard.ExceedsDailySellCap.selector);
    }

    /// panic-sell sized under the sell cap and the 0.5-share permission: now the target check is what stops it.
    function test_preset_panicSell_underCap_OvershootsTarget() public {
        _expectSell(0.3e18, PangoGuard.OvershootsTarget.selector);
    }

    // ---------------------------------------------------------------- AT-15 rebalance

    /// SetDrift(tNVDA, +30%) → 237.12: sell 0.1439 tNVDA, then buy 18.38 tUSDC of tAAPL; both stay inside 35 ± 2.
    function test_AT15_rebalanceAfterDrift() public {
        nvdaFeed.setAnswer(237_12000000);
        swap.setPrice(address(nvda), 237_12000000);
        assertEq(guard.weightOf(rina, address(nvda)), 4117, "41.2% after the drift");

        _sell(nvdaPerm, 0.1439e18);
        _buy(address(aapl), 18.38e6);

        assertApproxEqAbs(guard.weightOf(rina, address(nvda)), 3500, 5);
        assertApproxEqAbs(guard.weightOf(rina, address(aapl)), 3500, 5);
        _guardHoldsNothing();
    }

    // ---------------------------------------------------------------- sell-path coverage

    function test_sell_CorporateActionPending() public {
        uint256 eff = block.timestamp + 30 minutes;
        nvda.updateUIMultiplier(10e18, eff);
        _expectSell(0.02e18, PangoGuard.CorporateActionPending.selector);
    }

    function test_sell_InvalidFeedAnswer() public {
        nvdaFeed.setAnswer(0);
        _expectSell(0.02e18, PangoGuard.InvalidFeedAnswer.selector);
    }

    function test_previewSell_earlyErrors() public {
        (bytes4 sel,,) = guard.previewSell(rina, address(_newStock("tDOGE", 18)), 1e18);
        assertEq(sel, PangoGuard.TokenNotAllowed.selector);
        vm.prank(rina);
        guard.setPaused(true);
        (sel,,) = guard.previewSell(rina, address(nvda), 0.02e18);
        assertEq(sel, PangoGuard.AccountPaused.selector);
    }

    /// Router takes half the stock: the unsold half goes back to Rina, the guard keeps nothing.
    function test_sell_hostileRouterUnderPull_refundsStock() public {
        HostileRouter h = new HostileRouter(address(this), address(usdc));
        _stock(address(h));
        h.setMode(HostileRouter.Mode.UNDER_PULL, address(0), "");
        vm.prank(admin);
        guard.setRouter(address(h));
        uint256 before = nvda.balanceOf(rina);
        _sell(nvdaPerm, 0.02e18);
        assertEq(nvda.balanceOf(rina), before - 0.01e18);
        _guardHoldsNothing();
    }

    // ---------------------------------------------------------------- helpers

    /// The preview names the error, and the real call reverts with the same one first.
    function _expectBuy(address token, uint256 usdcIn, bytes4 expected) internal {
        (bytes4 sel,,) = guard.previewBuy(rina, token, usdcIn);
        assertEq(sel, expected, "previewBuy");
        vm.prank(agent);
        vm.expectPartialRevert(expected);
        guard.buy(usdcPerm, token, usdcIn);
    }

    function _expectSell(uint256 rawIn, bytes4 expected) internal {
        (bytes4 sel,,) = guard.previewSell(rina, address(nvda), rawIn);
        assertEq(sel, expected, "previewSell");
        vm.prank(agent);
        vm.expectPartialRevert(expected);
        guard.sell(nvdaPerm, address(nvda), rawIn);
    }
}
