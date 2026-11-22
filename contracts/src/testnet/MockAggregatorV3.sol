// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {AggregatorV3Interface} from "../interfaces/AggregatorV3Interface.sol";

/// Test price feed (API-CONTRACT §3.3): 8 decimals, USDC per UI share. The deployer moves it with the
/// scenario scripts; `setAnswerAt` backdates `updatedAt` to fake a weekend freeze or a dead feed.
contract MockAggregatorV3 is AggregatorV3Interface, Ownable {
    struct Round {
        int256 answer;
        uint256 updatedAt;
    }

    string public override description;
    uint80 public latestRound;
    mapping(uint80 => Round) internal _rounds;

    error NoSuchRound(uint80 roundId);

    constructor(address owner_, string memory description_) Ownable(owner_) {
        description = description_;
    }

    function decimals() external pure override returns (uint8) {
        return 8;
    }

    function setAnswer(int256 answer) external onlyOwner {
        _push(answer, block.timestamp);
    }

    function setAnswerAt(int256 answer, uint256 updatedAt) external onlyOwner {
        _push(answer, updatedAt);
    }

    function latestRoundData() external view override returns (uint80, int256, uint256, uint256, uint80) {
        return getRoundData(latestRound);
    }

    function getRoundData(uint80 roundId) public view override returns (uint80, int256, uint256, uint256, uint80) {
        Round memory r = _rounds[roundId];
        if (r.updatedAt == 0) revert NoSuchRound(roundId);
        return (roundId, r.answer, r.updatedAt, r.updatedAt, roundId);
    }

    function _push(int256 answer, uint256 updatedAt) internal {
        _rounds[++latestRound] = Round(answer, updatedAt);
    }
}
