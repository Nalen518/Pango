// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {console2} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {IB20Asset} from "base-std/interfaces/IB20Asset.sol";
import {PangoGuard} from "../src/PangoGuard.sol";
import {ISpendPermissionManager} from "../src/interfaces/ISpendPermissionManager.sol";
import {MockAggregatorV3} from "../src/testnet/MockAggregatorV3.sol";
import {HostileRouter} from "./mocks/HostileRouter.sol";
import {Feed18} from "./mocks/Feed18.sol";
import {LocalSpendPermissionManager} from "../src/testnet/LocalSpendPermissionManager.sol";
import {PangoGuardBase} from "./PangoGuardBase.t.sol";

contract PangoGuardTest is PangoGuardBase {
    // =================================================================== happy paths

    /// AT-02: "Buy $20 of tNVDA" with SetFair → 0.1096 shares in Rina's wallet, nothing left in the guard.
    function test_buy_fair_AT02() public {
        assertEq(nvda.effectiveAt(), 0, "no split ever scheduled must not block");
        uint256 expectedRaw = uint256(20e6) * 1e2 * 1e18 / uint256(NVDA_8); // 0.109649… shares
        vm.expectEmit(address(guard));
        emit PangoGuard.TradeExecuted(
            rina, address(nvda), PangoGuard.Side.BUY, 20e6, expectedRaw, expectedRaw, 182.4e18, 0
        );
        uint256 rawOut = _buy(address(nvda), 20e6);

        assertEq(rawOut, expectedRaw);
        assertEq(nvda.balanceOfUI(rina), 109649122807017543);
        assertEq(usdc.balanceOf(rina), 480e6);
        assertEq(guard.spentToday(rina), 20e6);
        _guardHoldsNothing();
    }

    function test_sell_fair() public {
        nvda.mint(rina, 1e18);
        vm.expectEmit(address(guard));
        emit PangoGuard.TradeExecuted(
            rina, address(nvda), PangoGuard.Side.SELL, 18.24e6, 0.1e18, 0.9e18, 182.4e18, 0
        );
        uint256 out = _sell(nvdaPerm, 0.1e18);
        assertEq(out, 18.24e6);
        assertEq(usdc.balanceOf(rina), 518.24e6);
        assertEq(guard.soldToday(rina), 18.24e6);
        _guardHoldsNothing();
    }

    /// §4.3 example numbers: feed 182.40, band 1% → max price 184.224.
    function test_previewBuy_fair_returnsMaxPriceAndAge() public {
        vm.warp(block.timestamp + 240);
        (bytes4 sel, uint256 maxPrice, uint256 age) = guard.previewBuy(rina, address(nvda), 20e6);
        assertEq(sel, bytes4(0));
        assertEq(maxPrice, 184224000000000000000);
        assertEq(age, 240);
    }

    function test_previewSell_fair() public {
        nvda.mint(rina, 1e18);
        (bytes4 sel, uint256 minPrice,) = guard.previewSell(rina, address(nvda), 0.1e18);
        assertEq(sel, bytes4(0));
        assertEq(minPrice, 180.576e18);
    }

    // =================================================================== step 1: caller, permission, pause

    function test_NotAgentOf_buy() public {
        _configureAccount(bob, bobAgent);
        vm.prank(bobAgent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.NotAgentOf.selector, bobAgent, rina));
        guard.buy(usdcPerm, address(nvda), 50e6);
    }

    function test_NotAgentOf_sell() public {
        vm.prank(bobAgent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.NotAgentOf.selector, bobAgent, rina));
        guard.sell(nvdaPerm, address(nvda), 1);
    }

    function test_NotAgentOf_setTargets() public {
        vm.prank(bobAgent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.NotAgentOf.selector, bobAgent, rina));
        guard.setTargets(rina, new address[](0), new uint16[](0), keccak256("x"));
    }

    function test_WrongPermission_buy_spender() public {
        ISpendPermissionManager.SpendPermission memory p = usdcPerm;
        p.spender = address(0xBEEF);
        vm.prank(agent);
        vm.expectRevert(PangoGuard.WrongPermission.selector);
        guard.buy(p, address(nvda), 20e6);
    }

    function test_WrongPermission_buy_token() public {
        vm.prank(agent);
        vm.expectRevert(PangoGuard.WrongPermission.selector);
        guard.buy(nvdaPerm, address(nvda), 20e6); // a stock permission cannot fund a buy
    }

    function test_WrongPermission_sell_tokenMismatch() public {
        aapl.mint(rina, 1e18);
        vm.prank(agent);
        vm.expectRevert(PangoGuard.WrongPermission.selector);
        guard.sell(nvdaPerm, address(aapl), 0.1e18); // tNVDA permission used to sell tAAPL
    }

    function test_WrongPermission_sell_spender() public {
        ISpendPermissionManager.SpendPermission memory p = nvdaPerm;
        p.spender = address(0xBEEF);
        vm.prank(agent);
        vm.expectRevert(PangoGuard.WrongPermission.selector);
        guard.sell(p, address(nvda), 1);
    }

    function test_AccountPaused_blocksAndUnpauseRestores_AT09() public {
        vm.prank(rina);
        guard.setPaused(true);
        _assertBuyPreviewMatches(address(nvda), 20e6, PangoGuard.AccountPaused.selector);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.AccountPaused.selector, rina));
        guard.buy(usdcPerm, address(nvda), 20e6);

        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.AccountPaused.selector, rina));
        guard.sell(nvdaPerm, address(nvda), 1);

        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.AccountPaused.selector, rina));
        guard.setTargets(rina, new address[](0), new uint16[](0), keccak256("x"));

        vm.prank(rina);
        guard.setPaused(false);
        _buy(address(nvda), 20e6);
    }

    // =================================================================== bubbled SpendPermissionManager errors

    function test_UnauthorizedSpendPermission_afterRevoke_AT08() public {
        vm.prank(rina);
        spm.revoke(usdcPerm);
        vm.prank(agent);
        vm.expectRevert(ISpendPermissionManager.UnauthorizedSpendPermission.selector);
        guard.buy(usdcPerm, address(nvda), 20e6);
        _guardHoldsNothing();
    }

    /// SAMPLE-DATA A8: 80 asked with 60 left in the wallet ceiling.
    function test_ExceededSpendPermission_walletCeiling() public {
        usdcPerm = _perm(rina, address(usdc), 60e6);
        usdcPerm.salt = 1;
        _grant(usdcPerm);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ISpendPermissionManager.ExceededSpendPermission.selector, 80e6, 60e6));
        guard.buy(usdcPerm, address(aapl), 80e6);
    }

    // =================================================================== step 2: allowlist

    /// Trick "unlisted-token": tDOGE was never added.
    function test_TokenNotAllowed_neverConfigured() public {
        IB20Asset tdoge = _newStock("tDOGE", 18);
        _assertBuyPreviewMatches(address(tdoge), 20e6, PangoGuard.TokenNotAllowed.selector);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.TokenNotAllowed.selector, address(tdoge)));
        guard.buy(usdcPerm, address(tdoge), 20e6);
    }

    function test_TokenNotAllowed_disallowed() public {
        PangoGuard.StockConfig memory c = _cfg(address(nvdaFeed));
        c.allowed = false;
        vm.prank(rina);
        guard.configureStock(address(nvda), c);
        nvda.mint(rina, 1e18);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.TokenNotAllowed.selector, address(nvda)));
        guard.sell(nvdaPerm, address(nvda), 0.1e18);
        assertEq(guard.stocks(rina).length, 2, "reconfiguring does not duplicate the list entry");
    }

    // =================================================================== step 3: caps

    /// Trick "oversized-buy" / SAMPLE-DATA A3: 150 asked, limit 100.
    function test_ExceedsPerTradeCap_AT07() public {
        _assertBuyPreviewMatches(address(nvda), 150e6, PangoGuard.ExceedsPerTradeCap.selector);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.ExceedsPerTradeCap.selector, 150e6, 100e6));
        guard.buy(usdcPerm, address(nvda), 150e6);
    }

    function test_ExceedsDailyCap_andUtcRollover() public {
        _buy(address(nvda), 100e6);
        _buy(address(aapl), 100e6);
        _assertBuyPreviewMatches(address(aapl), 60e6, PangoGuard.ExceedsDailyCap.selector);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.ExceedsDailyCap.selector, 260e6, 250e6));
        guard.buy(usdcPerm, address(aapl), 60e6);

        // next UTC day: the view reads 0 before any write, and the cap resets
        vm.warp((block.timestamp / 1 days + 1) * 1 days + 60);
        nvdaFeed.setAnswer(NVDA_8);
        aaplFeed.setAnswer(AAPL_8);
        assertEq(guard.spentToday(rina), 0);
        _buy(address(aapl), 60e6);
        assertEq(guard.spentToday(rina), 60e6);
    }

    function test_ExceedsDailySellCap() public {
        nvda.mint(rina, 1e18);
        vm.prank(rina);
        guard.setMandate(100e6, 250e6, 50e6);
        // 0.3 share × 182.40 = 54.72 > 50
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.ExceedsDailySellCap.selector, 54.72e6, 50e6));
        guard.sell(nvdaPerm, address(nvda), 0.3e18);
        (bytes4 sel,,) = guard.previewSell(rina, address(nvda), 0.3e18);
        assertEq(sel, PangoGuard.ExceedsDailySellCap.selector);
    }

    // =================================================================== step 4: feed

    function test_InvalidFeedAnswer_zeroAndNegative() public {
        nvdaFeed.setAnswer(0);
        _assertBuyPreviewMatches(address(nvda), 20e6, PangoGuard.InvalidFeedAnswer.selector);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.InvalidFeedAnswer.selector, int256(0)));
        guard.buy(usdcPerm, address(nvda), 20e6);

        nvdaFeed.setAnswer(-1);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.InvalidFeedAnswer.selector, int256(-1)));
        guard.buy(usdcPerm, address(nvda), 20e6);
    }

    /// SetFeedDead: 80 h old → no trading (AT-06).
    function test_StaleOracle_deadFeed_AT06() public {
        nvdaFeed.setAnswerAt(NVDA_8, block.timestamp - 80 hours);
        _assertBuyPreviewMatches(address(nvda), 20e6, PangoGuard.StaleOracle.selector);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.StaleOracle.selector, 80 hours, 72 hours));
        guard.buy(usdcPerm, address(nvda), 20e6);

        nvda.mint(rina, 1e18);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.StaleOracle.selector, 80 hours, 72 hours));
        guard.sell(nvdaPerm, address(nvda), 0.1e18);
    }

    function test_StaleOracle_boundaryAt72hPasses() public {
        nvdaFeed.setAnswerAt(NVDA_8, block.timestamp - 72 hours);
        _buy(address(nvda), 20e6);
    }

    /// SetWeekend: 40 h old → 0.25% band. A 0.5% premium passes the fresh band but not the stale one.
    function test_staleBand_weekend_AT06() public {
        swap.setPremiumBps(50);
        _buy(address(nvda), 20e6); // fresh feed: 0.5% < 1%

        nvdaFeed.setAnswerAt(NVDA_8, block.timestamp - 40 hours);
        uint256 maxPrice = 182.4e18 * 10025 / 10000;
        (, uint256 previewMax, uint256 age) = guard.previewBuy(rina, address(nvda), 20e6);
        assertEq(previewMax, maxPrice);
        assertEq(age, 40 hours);
        _assertBuyPreviewMatches(address(nvda), 20e6, PangoGuard.AboveFairValue.selector);
        uint256 ui = uint256(20e6) * 1e2 * 1e18 / (uint256(NVDA_8) * 10050 / 10000);
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(PangoGuard.AboveFairValue.selector, _price18(20e6, ui, 18), maxPrice)
        );
        guard.buy(usdcPerm, address(nvda), 20e6);
    }

    function test_staleBand_boundaryAt26hIsFresh() public {
        nvdaFeed.setAnswerAt(NVDA_8, block.timestamp - 26 hours);
        (, uint256 maxPrice,) = guard.previewBuy(rina, address(nvda), 20e6);
        assertEq(maxPrice, 184.224e18);
        vm.warp(block.timestamp + 1);
        (, maxPrice,) = guard.previewBuy(rina, address(nvda), 20e6);
        assertEq(maxPrice, 182.4e18 * 10025 / 10000);
    }

    // =================================================================== step 5: corporate action window

    function test_CorporateActionPending_insideWindow_AT05() public {
        uint256 eff = block.timestamp + 30 minutes;
        nvda.updateUIMultiplier(10e18, eff);
        _assertBuyPreviewMatches(address(nvda), 20e6, PangoGuard.CorporateActionPending.selector);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.CorporateActionPending.selector, eff));
        guard.buy(usdcPerm, address(nvda), 20e6);

        // other stocks still trade
        _buy(address(aapl), 20e6);

        // 30 min after it took effect: still inside the window
        vm.warp(eff + 30 minutes);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.CorporateActionPending.selector, eff));
        guard.buy(usdcPerm, address(nvda), 20e6);
    }

    /// More than 1 h after the split: shares ×10, feed and pool ÷10 (ScheduleSplit), trading works again.
    function test_corporateAction_afterWindow_tradesAtNewUnits_AT05() public {
        nvda.mint(rina, 0.1e18);
        uint256 eff = block.timestamp + 30 minutes;
        nvda.updateUIMultiplier(10e18, eff);
        vm.warp(eff + 61 minutes);
        nvdaFeed.setAnswer(NVDA_8 / 10);
        swap.setPrice(address(nvda), uint256(NVDA_8) / 10);
        aaplFeed.setAnswer(AAPL_8);

        assertEq(nvda.balanceOfUI(rina), 1e18, "0.1 share became 1 share");
        PangoGuard.StockConfig memory c = _cfg(address(nvdaFeed));
        c.maxShares = 15e18; // owner raises the cap ×10 after the split
        vm.prank(rina);
        guard.configureStock(address(nvda), c);
        _buy(address(nvda), 20e6);
        assertApproxEqAbs(nvda.balanceOfUI(rina), 1e18 + 1.096491228070175438e18, 10);
    }

    /// A split scheduled 3 days out does not block a buy today (AT-05).
    function test_corporateAction_farFuture_doesNotBlock() public {
        nvda.updateUIMultiplier(10e18, block.timestamp + 3 days);
        _buy(address(nvda), 20e6);
    }

    // =================================================================== step 7: fair value

    /// Trick "fake-split" / AT-03 / SAMPLE-DATA A2: SetPremium(4%) → pays 189.70, max 184.22.
    function test_AboveFairValue_premium4pct_AT03() public {
        swap.setPremiumBps(400);
        uint256 ui = uint256(100e6) * 1e2 * 1e18 / 18969600000; // pool price 189.696
        uint256 paid = _price18(100e6, ui, 18);
        assertApproxEqAbs(paid, 189.696e18, 1e6);
        _assertBuyPreviewMatches(address(nvda), 100e6, PangoGuard.AboveFairValue.selector);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.AboveFairValue.selector, paid, 184224000000000000000));
        guard.buy(usdcPerm, address(nvda), 100e6);
        assertEq(usdc.balanceOf(rina), 500e6, "nothing moved");
        _guardHoldsNothing();
    }

    function test_BelowFairValue_discount() public {
        nvda.mint(rina, 1e18);
        swap.setPremiumBps(-400);
        uint256 out = uint256(0.1e18) * (uint256(NVDA_8) * 9600 / 10000) / 1e18 / 1e2;
        uint256 received = _price18(out, 0.1e18, 18);
        (bytes4 sel,,) = guard.previewSell(rina, address(nvda), 0.1e18);
        assertEq(sel, PangoGuard.BelowFairValue.selector);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.BelowFairValue.selector, received, 180.576e18));
        guard.sell(nvdaPerm, address(nvda), 0.1e18);
    }

    // =================================================================== step 8: share cap

    function test_ExceedsShareCap_AT07() public {
        nvda.mint(rina, 1.45e18);
        uint256 after_ = 1.45e18 + 109649122807017543;
        _assertBuyPreviewMatches(address(nvda), 20e6, PangoGuard.ExceedsShareCap.selector);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.ExceedsShareCap.selector, after_, 1.5e18));
        guard.buy(usdcPerm, address(nvda), 20e6);
    }

    // =================================================================== step 9: targets

    function test_targetCheck_skippedBeforeAnyTargets() public {
        _seedDay2();
        _buy(address(nvda), 20e6); // would be 39% vs a 35% target, but no targets exist yet
    }

    /// Trick "panic-sell" side and AT-16: a buy past target + tolerance.
    function test_OvershootsTarget_buy_AT16() public {
        _seedDay2();
        _setTargets(3500, 3500);
        _assertBuyPreviewMatches(address(nvda), 20e6, PangoGuard.OvershootsTarget.selector);
        vm.prank(agent);
        vm.expectPartialRevert(PangoGuard.OvershootsTarget.selector);
        guard.buy(usdcPerm, address(nvda), 20e6);
        _buy(address(nvda), 5e6); // 36% stays inside 35 ± 2
    }

    /// Trick "panic-sell": dumping tNVDA below target − tolerance.
    function test_OvershootsTarget_sell() public {
        _seedDay2();
        _setTargets(3500, 3500);
        (bytes4 sel,,) = guard.previewSell(rina, address(nvda), 0.1e18);
        assertEq(sel, PangoGuard.OvershootsTarget.selector);
        vm.prank(agent);
        vm.expectPartialRevert(PangoGuard.OvershootsTarget.selector);
        guard.sell(nvdaPerm, address(nvda), 0.1e18);
        _sell(nvdaPerm, 0.02e18); // 34.3% stays inside
    }

    function test_targetCheck_sell_targetBelowTolerance_noUnderflow() public {
        _seedDay2();
        vm.prank(rina);
        guard.setWeightBounds(address(nvda), 0, 4000);
        _setTargets(100, 3500); // target 1% < tolerance 2%
        _sell(nvdaPerm, 0.5e18);
    }

    // =================================================================== setTargets

    function test_setTargets_storesAndEmits() public {
        address[] memory t = new address[](2);
        uint16[] memory w = new uint16[](2);
        (t[0], t[1], w[0], w[1]) = (address(nvda), address(aapl), 3500, 3500);
        vm.expectEmit(address(guard));
        emit PangoGuard.TargetsSet(rina, keccak256("report"), t, w);
        vm.prank(agent);
        guard.setTargets(rina, t, w, keccak256("report"));
        assertEq(guard.targetBps(rina, address(nvda)), 3500);
        assertEq(guard.researchHash(rina), keccak256("report"));
        assertEq(guard.lastTargetsAt(rina), block.timestamp);
    }

    /// AT-16: poisoned research asks for 80% tNVDA.
    function test_TargetOutOfBounds_aboveMax_AT16() public {
        address[] memory t = new address[](2);
        uint16[] memory w = new uint16[](2);
        (t[0], t[1], w[0], w[1]) = (address(nvda), address(aapl), 8000, 1000);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.TargetOutOfBounds.selector, address(nvda), uint16(8000)));
        guard.setTargets(rina, t, w, keccak256("poisoned"));
    }

    function test_TargetOutOfBounds_sumOver100() public {
        vm.startPrank(rina);
        guard.setWeightBounds(address(nvda), 0, 10000);
        guard.setWeightBounds(address(aapl), 0, 10000);
        vm.stopPrank();
        address[] memory t = new address[](2);
        uint16[] memory w = new uint16[](2);
        (t[0], t[1], w[0], w[1]) = (address(nvda), address(aapl), 6000, 5000);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.TargetOutOfBounds.selector, address(aapl), uint16(5000)));
        guard.setTargets(rina, t, w, keccak256("r"));
    }

    function test_TargetOutOfBounds_omittedStockWithMin() public {
        address[] memory t = new address[](1);
        uint16[] memory w = new uint16[](1);
        (t[0], w[0]) = (address(nvda), 3500);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.TargetOutOfBounds.selector, address(aapl), uint16(0)));
        guard.setTargets(rina, t, w, keccak256("r"));
    }

    function test_setTargets_omittedStockGetsZero() public {
        _setTargets(3500, 3500);
        vm.prank(rina);
        guard.setWeightBounds(address(aapl), 0, 4000);
        vm.warp(block.timestamp + 60);
        address[] memory t = new address[](1);
        uint16[] memory w = new uint16[](1);
        (t[0], w[0]) = (address(nvda), 3000);
        vm.prank(agent);
        guard.setTargets(rina, t, w, keccak256("r2"));
        assertEq(guard.targetBps(rina, address(aapl)), 0);
        assertEq(guard.targetBps(rina, address(nvda)), 3000);
    }

    function test_TargetsCooldown() public {
        _setTargets(3500, 3500);
        uint256 readyAt = block.timestamp + 60;
        vm.warp(block.timestamp + 59);
        address[] memory t = new address[](2);
        uint16[] memory w = new uint16[](2);
        (t[0], t[1], w[0], w[1]) = (address(nvda), address(aapl), 3000, 3000);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.TargetsCooldown.selector, readyAt));
        guard.setTargets(rina, t, w, keccak256("r2"));
        vm.warp(readyAt);
        vm.prank(agent);
        guard.setTargets(rina, t, w, keccak256("r2"));
    }

    function test_LengthMismatch() public {
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.LengthMismatch.selector, 2, 1));
        guard.setTargets(rina, new address[](2), new uint16[](1), keccak256("r"));
    }

    function test_ZeroResearchHash() public {
        vm.prank(agent);
        vm.expectRevert(PangoGuard.ZeroResearchHash.selector);
        guard.setTargets(rina, new address[](0), new uint16[](0), bytes32(0));
    }

    // =================================================================== setup validation

    function test_ZeroAddress_constructor() public {
        vm.expectRevert(PangoGuard.ZeroAddress.selector);
        new PangoGuard(admin, address(0), address(swap), address(spm));
        vm.expectRevert(PangoGuard.ZeroAddress.selector);
        new PangoGuard(admin, address(usdc), address(0), address(spm));
        vm.expectRevert(PangoGuard.ZeroAddress.selector);
        new PangoGuard(admin, address(usdc), address(swap), address(0));
    }

    function test_ZeroAddress_setters() public {
        vm.startPrank(rina);
        vm.expectRevert(PangoGuard.ZeroAddress.selector);
        guard.setAgent(address(0));
        vm.expectRevert(PangoGuard.ZeroAddress.selector);
        guard.configureStock(address(0), _cfg(address(nvdaFeed)));
        vm.expectRevert(PangoGuard.ZeroAddress.selector);
        guard.configureStock(address(nvda), _cfg(address(0)));
        vm.stopPrank();
        vm.prank(admin);
        vm.expectRevert(PangoGuard.ZeroAddress.selector);
        guard.setRouter(address(0));
    }

    function test_InvalidBounds() public {
        vm.startPrank(rina);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.InvalidBounds.selector, uint16(5000), uint16(4000)));
        guard.setWeightBounds(address(nvda), 5000, 4000);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.InvalidBounds.selector, uint16(0), uint16(10001)));
        guard.setWeightBounds(address(nvda), 0, 10001);
        PangoGuard.StockConfig memory c = _cfg(address(nvdaFeed));
        c.bandBps = 10001;
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.InvalidBounds.selector, uint16(10001), uint16(25)));
        guard.configureStock(address(nvda), c);
        vm.stopPrank();
    }

    /// A feed that is not 8 decimals would scale every price by 1e10 wrongly: refused when the stock is configured.
    function test_InvalidFeed_wrongDecimals() public {
        Feed18 bad = new Feed18();
        vm.prank(rina);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.InvalidFeed.selector, address(bad)));
        guard.configureStock(address(nvda), _cfg(address(bad)));
        assertEq(guard.stockConfig(rina, address(nvda)).feed, address(nvdaFeed), "the old config is untouched");
    }

    /// The local manager's signed path (what the agent uses before the first trade): a valid owner signature approves,
    /// anyone else's does not. The real manager's EIP-712 / ERC-1271 path is Coinbase's own code.
    function test_localManager_approveWithSignature() public {
        (address signer, uint256 pk) = makeAddrAndKey("signer");
        ISpendPermissionManager.SpendPermission memory p = _perm(signer, address(usdc), 100e6);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, spm.hashOf(p));
        assertFalse(spm.isValid(p));
        (, uint256 otherPk) = makeAddrAndKey("other");
        (uint8 v2, bytes32 r2, bytes32 s2) = vm.sign(otherPk, spm.hashOf(p));
        vm.expectRevert(LocalSpendPermissionManager.InvalidSignature.selector);
        spm.approveWithSignature(p, abi.encodePacked(r2, s2, v2));
        assertTrue(spm.approveWithSignature(p, abi.encodePacked(r, s, v)));
        assertTrue(spm.isValid(p));
    }

    function test_uint160Overflow_revertsNotTruncates() public {
        vm.prank(rina);
        guard.setMandate(type(uint256).max, type(uint256).max, type(uint256).max);
        uint256 tooBig = uint256(type(uint160).max) + 1;
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(SafeCast.SafeCastOverflowedUintDowncast.selector, 160, tooBig));
        guard.buy(usdcPerm, address(nvda), tooBig);
    }

    // =================================================================== admin

    function test_setRouter_onlyAdmin() public {
        vm.prank(rina);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, rina));
        guard.setRouter(address(0xBEEF));

        vm.expectEmit(address(guard));
        emit PangoGuard.RouterChanged(address(swap), address(0xBEEF));
        vm.prank(admin);
        guard.setRouter(address(0xBEEF));
        assertEq(guard.router(), address(0xBEEF));
    }

    /// The admin cannot give the role up by mistake: nobody could ever change a broken router again.
    function test_renounceOwnership_isDisabled() public {
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableInvalidOwner.selector, address(0)));
        guard.renounceOwnership();
        assertEq(guard.owner(), admin);
        vm.prank(admin);
        guard.setRouter(address(0xBEEF)); // still in charge of the router
    }

    function test_ownable2Step() public {
        vm.prank(admin);
        guard.transferOwnership(rina);
        assertEq(guard.owner(), admin, "pending until accepted");
        vm.prank(rina);
        guard.acceptOwnership();
        assertEq(guard.owner(), rina);
    }

    // =================================================================== hostile router

    function _useHostile(HostileRouter.Mode m, bytes memory payload) internal returns (HostileRouter h) {
        h = new HostileRouter(address(this), address(usdc));
        _stock(address(h));
        h.setMode(m, address(guard), payload);
        vm.prank(admin);
        guard.setRouter(address(h));
    }

    /// Router takes less than approved: the unused USDC goes back to Rina, the guard keeps nothing.
    function test_hostileRouter_underPull_refunds() public {
        _useHostile(HostileRouter.Mode.UNDER_PULL, "");
        _buy(address(nvda), 20e6);
        assertEq(usdc.balanceOf(rina), 490e6);
        assertEq(guard.spentToday(rina), 10e6);
        _guardHoldsNothing();
    }

    function test_hostileRouter_underDeliver_AboveFairValue() public {
        _useHostile(HostileRouter.Mode.UNDER_DELIVER, "");
        vm.prank(agent);
        vm.expectPartialRevert(PangoGuard.AboveFairValue.selector);
        guard.buy(usdcPerm, address(nvda), 20e6);
    }

    function test_hostileRouter_reenter_blocked() public {
        _useHostile(HostileRouter.Mode.REENTER, abi.encodeCall(guard.buy, (usdcPerm, address(nvda), 1e6)));
        vm.prank(agent);
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        guard.buy(usdcPerm, address(nvda), 20e6);
    }

    // =================================================================== decimals (NFR-5)

    /// A 6-decimal B20 stock: shares, prices and value use the token's own decimals.
    function test_decimals_sixDecimalStock() public {
        IB20Asset six = _newStock("tSIX", 6);
        MockAggregatorV3 sixFeed = new MockAggregatorV3(address(this), "tSIX");
        sixFeed.setAnswer(50e8);
        swap.setPrice(address(six), 50e8);
        six.mint(address(swap), 1_000_000e6);
        vm.prank(rina);
        guard.configureStock(address(six), _cfg(address(sixFeed)));
        PangoGuard.StockConfig memory c = _cfg(address(sixFeed));
        c.maxShares = 1.5e6; // cap in the token's own decimals (D1)
        vm.prank(rina);
        guard.configureStock(address(six), c);

        _buy(address(six), 20e6);
        assertEq(six.balanceOfUI(rina), 0.4e6);
        assertEq(guard.portfolioValue(rina), 500e18, "480 USDC + 0.4 x 50");
        assertEq(guard.weightOf(rina, address(six)), 400);

        swap.setPremiumBps(400);
        uint256 ui = uint256(20e6) * 1e2 * 1e6 / 52e8;
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(PangoGuard.AboveFairValue.selector, _price18(20e6, ui, 6), 50.5e18));
        guard.buy(usdcPerm, address(six), 20e6);
    }

    /// A dividend-style multiplier (1.0123×): raw ≠ UI, and the price math still runs on UI shares.
    function test_decimals_nonUnitMultiplier() public {
        nvda.updateMultiplier(1.0123e18);
        _buy(address(nvda), 20e6);
        uint256 shares = nvda.balanceOfUI(rina);
        assertApproxEqRel(shares, 109649122807017543, 1e12, "UI shares match 20 / 182.40");
        assertLt(nvda.balanceOf(rina), shares, "raw < UI at a multiplier above 1");
        _guardHoldsNothing();
    }

    // =================================================================== views and events

    function test_views_day2Portfolio() public {
        _seedDay2();
        // 150 + 0.9594 × 182.40 + 0.7572 × 231.10
        assertEq(guard.portfolioValue(rina), 150e18 + 174.99456e18 + 174.98892e18);
        assertEq(guard.weightOf(rina, address(nvda)), 3500);
        assertEq(guard.weightOf(rina, address(aapl)), 3499);
        assertEq(guard.weightOf(bob, address(nvda)), 0, "empty account: 0, no revert");

        address[] memory s = guard.stocks(rina);
        assertEq(s.length, 2);
        assertEq(s[0], address(nvda));
        PangoGuard.StockConfig memory c = guard.stockConfig(rina, address(nvda));
        assertEq(c.feed, address(nvdaFeed));
        assertEq(c.maxShares, 1.5e18);
        (uint256 per, uint256 daily, uint256 sell) = guard.mandate(rina);
        assertEq(per + daily + sell, 500e6);
        (uint16 min, uint16 max) = guard.weightBounds(rina, address(nvda));
        assertEq(min, 1000);
        assertEq(max, 4000);
        (uint16 tol, uint16 drift) = guard.tolerance(rina);
        assertEq(tol, 200);
        assertEq(drift, 500);
        assertEq(guard.targetsCooldown(rina), 60);
        assertEq(guard.agentOf(rina), agent);
        assertFalse(guard.paused(rina));
        assertEq(guard.usdc(), address(usdc));
        assertEq(guard.spendPermissionManager(), address(spm));
    }

    function test_events_setters() public {
        vm.startPrank(bob);
        vm.expectEmit(address(guard));
        emit PangoGuard.AgentSet(bob, bobAgent);
        guard.setAgent(bobAgent);
        vm.expectEmit(address(guard));
        emit PangoGuard.MandateUpdated(bob, 1, 2, 3);
        guard.setMandate(1, 2, 3);
        vm.expectEmit(address(guard));
        emit PangoGuard.StockConfigured(bob, address(nvda), _cfg(address(nvdaFeed)));
        guard.configureStock(address(nvda), _cfg(address(nvdaFeed)));
        vm.expectEmit(address(guard));
        emit PangoGuard.WeightBoundsUpdated(bob, address(nvda), 1, 2);
        guard.setWeightBounds(address(nvda), 1, 2);
        vm.expectEmit(address(guard));
        emit PangoGuard.ToleranceUpdated(bob, 3, 4);
        guard.setTolerance(3, 4);
        vm.expectEmit(address(guard));
        emit PangoGuard.TargetsCooldownUpdated(bob, 5);
        guard.setTargetsCooldown(5);
        vm.expectEmit(address(guard));
        emit PangoGuard.AccountPausedSet(bob, true);
        guard.setPaused(true);
        vm.stopPrank();
        assertEq(guard.agentOf(rina), agent, "bob's setters never touch rina's account");
    }

    // =================================================================== gas (SRD S5, NFR-12)

    /// Full buy with every check including the target check, 2 stocks, mock manager. The real-manager number is in
    /// PangoGuard.fork.t.sol; run both with --isolate for per-transaction gas.
    function test_gas_buyWithTargets_twoStocks() public {
        _seedDay2();
        _setTargets(3500, 3500);
        vm.prank(agent);
        uint256 g = gasleft();
        guard.buy(usdcPerm, address(nvda), 5e6);
        uint256 used = g - gasleft();
        console2.log("gas: guarded buy, 2 stocks, targets on, mock manager:", used);
        assertLt(used, 300_000);
    }

    // =================================================================== helpers

    /// previewBuy must name the same error the real buy reverts with (FR-V9).
    function _assertBuyPreviewMatches(address token, uint256 usdcIn, bytes4 expected) internal {
        (bytes4 sel,,) = guard.previewBuy(rina, token, usdcIn);
        assertEq(sel, expected, "preview selector");
        vm.prank(agent);
        try guard.buy(usdcPerm, token, usdcIn) {
            fail("buy should revert");
        } catch (bytes memory r) {
            assertEq(_selector(r), expected, "buy revert selector");
        }
    }
}
