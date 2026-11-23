// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// TEST ONLY: a feed on the wrong scale (18 decimals), which the guard must refuse in configureStock.
contract Feed18 {
    function decimals() external pure returns (uint8) {
        return 18;
    }
}
