// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// Subset of Coinbase's SpendPermissionManager, copied from coinbase/spend-permissions
/// src/SpendPermissionManager.sol (commit e0004e6). Deployed at 0xf85210B21cC50302F477BA56686d2019dC9b67Ad
/// on Base Sepolia and Base mainnet (API-CONTRACT §6.5). Only `spend` is called by PangoGuard.
interface ISpendPermissionManager {
    struct SpendPermission {
        address account; // owner's Base Account
        address spender; // PangoGuard
        address token; // tUSDC (buy) or a stock (sell)
        uint160 allowance; // per period
        uint48 period; // seconds
        uint48 start;
        uint48 end;
        uint256 salt;
        bytes extraData;
    }

    error InvalidSender(address sender, address expected);
    error UnauthorizedSpendPermission();
    error ExceededSpendPermission(uint256 value, uint256 allowance);
    error ZeroValue();
    error BeforeSpendPermissionStart(uint48 currentTimestamp, uint48 start);
    error AfterSpendPermissionEnd(uint48 currentTimestamp, uint48 end);

    /// msg.sender must be `spendPermission.spender`; moves `value` from the account to the spender.
    function spend(SpendPermission memory spendPermission, uint160 value) external;
    function approve(SpendPermission calldata spendPermission) external returns (bool);
    function approveWithSignature(SpendPermission calldata spendPermission, bytes calldata signature)
        external
        returns (bool);
    function revoke(SpendPermission calldata spendPermission) external;
    function isValid(SpendPermission memory spendPermission) external view returns (bool);
}
