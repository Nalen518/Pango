// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {PangoScript} from "./PangoScript.sol";

/// The demo levers of SRD section 7 (ResetDay is script/reset-day.sh, base-anvil only: forge scripts cannot move the
/// chain clock). One contract per scenario; pick it with --tc:
///   base-forge script script/Scenarios.s.sol --tc SetPremium --rpc-url $RPC --broadcast
/// All run as the deployer (owner of the feeds and StockSwap, operator of the test stocks). `SetFair` undoes every
/// other lever except a scheduled split and the time warp.
abstract contract Scenario is PangoScript {
    int256 internal constant NVDA_8 = 182_40000000;
    int256 internal constant AAPL_8 = 231_10000000;

    function run() external {
        _requireTestnet();
        Deployment memory d = _load();
        vm.startBroadcast(vm.envUint("DEPLOYER_PRIVATE_KEY"));
        _apply(d);
        vm.stopBroadcast();
    }

    function _apply(Deployment memory d) internal virtual;
}

/// Swap price = feed price, feed fresh. Expected: buys execute.
contract SetFair is Scenario {
    function _apply(Deployment memory d) internal override {
        d.nvdaFeed.setAnswer(NVDA_8);
        d.aaplFeed.setAnswer(AAPL_8);
        d.swap.setPrice(address(d.nvda), uint256(NVDA_8));
        d.swap.setPrice(address(d.aapl), uint256(AAPL_8));
        d.swap.setPremiumBps(0);
    }
}

/// Swap price 4% above the feed. Expected: AboveFairValue.
contract SetPremium is Scenario {
    function _apply(Deployment memory d) internal override {
        d.swap.setPremiumBps(400);
    }
}

/// tNVDA feed updatedAt 40 h back (answer unchanged). Expected: the tighter stale band, peeking pose.
contract SetWeekend is Scenario {
    function _apply(Deployment memory d) internal override {
        (, int256 answer,,,) = d.nvdaFeed.latestRoundData();
        d.nvdaFeed.setAnswerAt(answer, block.timestamp - 40 hours);
    }
}

/// tNVDA feed updatedAt 80 h back. Expected: StaleOracle.
contract SetFeedDead is Scenario {
    function _apply(Deployment memory d) internal override {
        (, int256 answer,,,) = d.nvdaFeed.latestRoundData();
        d.nvdaFeed.setAnswerAt(answer, block.timestamp - 80 hours);
    }
}

/// The issuer schedules a 10x multiplier on tNVDA, effective in 30 min. Expected: CorporateActionPending from now
/// until 1 h after the effective time. Run FinishSplit once the effective time has passed.
contract ScheduleSplit is Scenario {
    function _apply(Deployment memory d) internal override {
        d.nvda.updateUIMultiplier(10e18, block.timestamp + 30 minutes);
    }
}

/// Second half of ScheduleSplit, "as a real split would": feed and StockSwap price divided by 10 so the position
/// value is unchanged. Run it at the effective time (after the multiplier took effect).
contract FinishSplit is Scenario {
    function _apply(Deployment memory d) internal override {
        require(d.nvda.effectiveAt() <= block.timestamp, "split not effective yet");
        (, int256 answer,,,) = d.nvdaFeed.latestRoundData();
        d.nvdaFeed.setAnswer(answer / 10);
        d.swap.setPrice(address(d.nvda), d.swap.price8(address(d.nvda)) / 10);
    }
}

/// tNVDA feed and StockSwap price both +30%. Expected: tNVDA drifts past the trigger and the agent rebalances.
contract SetDrift is Scenario {
    function _apply(Deployment memory d) internal override {
        (, int256 answer,,,) = d.nvdaFeed.latestRoundData();
        d.nvdaFeed.setAnswer(answer * 130 / 100);
        d.swap.setPrice(address(d.nvda), d.swap.price8(address(d.nvda)) * 130 / 100);
    }
}
