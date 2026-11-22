// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IB20Asset} from "base-std/interfaces/IB20Asset.sol";
import {PangoGuard} from "../src/PangoGuard.sol";
import {ISpendPermissionManager} from "../src/interfaces/ISpendPermissionManager.sol";
import {StockSwap} from "../src/testnet/StockSwap.sol";
import {MockAggregatorV3} from "../src/testnet/MockAggregatorV3.sol";
import {PangoGuardBase} from "./PangoGuardBase.t.sol";

/// Random sequences of trades, price moves, premiums, time jumps and theft attempts.
contract GuardHandler is Test {
    PangoGuard guard;
    StockSwap swap;
    MockAggregatorV3 feed;
    IERC20 usdc;
    IB20Asset nvda;
    address rina;
    address agent;
    address thief;
    ISpendPermissionManager.SpendPermission usdcPerm;
    ISpendPermissionManager.SpendPermission nvdaPerm;

    uint256 public unfairTrades; // successful trades outside the band: must stay 0
    uint256 public trades;

    constructor(
        PangoGuard g,
        StockSwap s,
        MockAggregatorV3 f,
        IERC20 u,
        IB20Asset n,
        address r,
        address a,
        address t,
        ISpendPermissionManager.SpendPermission memory up,
        ISpendPermissionManager.SpendPermission memory np
    ) {
        (guard, swap, feed, usdc, nvda, rina, agent, thief) = (g, s, f, u, n, r, a, t);
        usdcPerm = up;
        nvdaPerm = np;
    }

    function buy(uint256 usdcIn) external {
        usdcIn = bound(usdcIn, 1, 120e6);
        (, int256 answer,,,) = feed.latestRoundData();
        uint256 sharesBefore = nvda.balanceOfUI(rina);
        uint256 usdcBefore = usdc.balanceOf(rina);
        vm.prank(agent);
        try guard.buy(usdcPerm, address(nvda), usdcIn) {
            trades++;
            uint256 got = nvda.balanceOfUI(rina) - sharesBefore;
            uint256 paid = usdcBefore - usdc.balanceOf(rina);
            // band 1% fresh; stale band is tighter, so 1% is the loosest allowed
            if (got == 0 || paid * 1e30 / got > uint256(answer) * 1e10 * 10_100 / 10_000) unfairTrades++;
        } catch {}
    }

    function sell(uint256 rawIn) external {
        rawIn = bound(rawIn, 1e12, 0.5e18);
        (, int256 answer,,,) = feed.latestRoundData();
        uint256 uiIn = nvda.toUIAmount(rawIn);
        uint256 usdcBefore = usdc.balanceOf(rina);
        vm.prank(agent);
        try guard.sell(nvdaPerm, address(nvda), rawIn) {
            trades++;
            uint256 got = usdc.balanceOf(rina) - usdcBefore;
            if (uiIn != 0 && got * 1e30 / uiIn < uint256(answer) * 1e10 * 9_900 / 10_000) unfairTrades++;
        } catch {}
    }

    /// Someone other than Rina's agent tries to use her permissions.
    function steal(uint256 amount) external {
        amount = bound(amount, 1, 100e6);
        vm.startPrank(thief);
        try guard.buy(usdcPerm, address(nvda), amount) {
            unfairTrades++;
        } catch {}
        try guard.sell(nvdaPerm, address(nvda), amount) {
            unfairTrades++;
        } catch {}
        vm.stopPrank();
    }

    function setPremium(int256 bps) external {
        swap.setPremiumBps(bound(bps, -600, 600));
    }

    function movePrice(uint256 price8) external {
        price8 = bound(price8, 50e8, 500e8);
        feed.setAnswer(int256(price8));
        swap.setPrice(address(nvda), price8);
    }

    function warp(uint256 secs) external {
        vm.warp(block.timestamp + bound(secs, 1, 30 hours));
    }
}

/// SRD §8 invariant: the guard's balances never change between transactions (it holds nothing), and Rina's funds
/// leave her wallet only through her own agent, into a swap inside the fair-value band.
contract PangoGuardInvariantTest is PangoGuardBase {
    GuardHandler handler;
    address thief = makeAddr("thief");

    function setUp() public override {
        super.setUp();
        nvda.mint(rina, 1e18);
        handler = new GuardHandler(
            guard, swap, nvdaFeed, usdc, nvda, rina, agent, thief, usdcPerm, nvdaPerm
        );
        // the handler drives the price levers
        swap.transferOwnership(address(handler));
        nvdaFeed.transferOwnership(address(handler));
        targetContract(address(handler));
    }

    function invariant_guardHoldsNothing() public view {
        _guardHoldsNothing();
    }

    function invariant_noUnfairOrStolenTrade() public view {
        assertEq(handler.unfairTrades(), 0);
    }

    function invariant_thiefGetsNothing() public view {
        assertEq(usdc.balanceOf(thief), 0);
        assertEq(nvda.balanceOf(thief), 0);
    }

    /// The handler really trades (a handler whose every call reverts would make the invariants vacuous).
    function test_handlerTrades() public {
        handler.buy(20e6);
        handler.sell(0.1e18);
        assertEq(handler.trades(), 2);
        assertEq(handler.unfairTrades(), 0);
    }
}
