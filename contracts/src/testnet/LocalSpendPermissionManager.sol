// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ISpendPermissionManager} from "../interfaces/ISpendPermissionManager.sol";

/// TEST ONLY. Mirrors the rules of Coinbase's SpendPermissionManager that PangoGuard depends on, with the same
/// function signatures and error names: only the spender can spend, funds go to the spender, a per-period allowance
/// counted from `start`, revoke from the account, start/end window. The real contract (with a real Coinbase Smart
/// Wallet) is exercised in PangoGuard.fork.t.sol.
/// shortcut: the account here is a plain address that approved this mock for its tokens; the real manager moves
/// tokens by making the smart wallet call approve itself. The fork test covers that path.
contract LocalSpendPermissionManager {
    error InvalidSignature();

    mapping(bytes32 => bool) public approved;
    mapping(bytes32 => bool) public revoked;
    mapping(bytes32 => mapping(uint256 periodStart => uint256)) public spentInPeriod;

    function hashOf(ISpendPermissionManager.SpendPermission memory p) public pure returns (bytes32) {
        return keccak256(abi.encode(p));
    }

    function approve(ISpendPermissionManager.SpendPermission calldata p) external returns (bool) {
        if (msg.sender != p.account) revert ISpendPermissionManager.InvalidSender(msg.sender, p.account);
        approved[hashOf(p)] = true;
        return true;
    }

    /// Same entry point as Coinbase's: anyone (the agent) submits the owner's signed permission. The real manager checks an
    /// EIP-712 signature through ERC-1271 (a smart wallet); this stand-in checks a plain ECDSA signature of hashOf(p) by
    /// the account key, enough to exercise the agent's store-then-approve flow locally.
    function approveWithSignature(ISpendPermissionManager.SpendPermission calldata p, bytes calldata signature)
        external
        returns (bool)
    {
        if (ECDSA.recover(hashOf(p), signature) != p.account) revert InvalidSignature();
        approved[hashOf(p)] = true;
        return true;
    }

    function revoke(ISpendPermissionManager.SpendPermission calldata p) external {
        if (msg.sender != p.account) revert ISpendPermissionManager.InvalidSender(msg.sender, p.account);
        revoked[hashOf(p)] = true;
    }

    function isValid(ISpendPermissionManager.SpendPermission memory p) public view returns (bool) {
        bytes32 h = hashOf(p);
        return approved[h] && !revoked[h];
    }

    function spend(ISpendPermissionManager.SpendPermission memory p, uint160 value) external {
        if (msg.sender != p.spender) revert ISpendPermissionManager.InvalidSender(msg.sender, p.spender);
        if (value == 0) revert ISpendPermissionManager.ZeroValue();
        if (!isValid(p)) revert ISpendPermissionManager.UnauthorizedSpendPermission();
        uint48 nowTs = uint48(block.timestamp);
        if (nowTs < p.start) revert ISpendPermissionManager.BeforeSpendPermissionStart(nowTs, p.start);
        if (nowTs >= p.end) revert ISpendPermissionManager.AfterSpendPermissionEnd(nowTs, p.end);
        uint256 periodStart = p.start + (nowTs - p.start) / p.period * p.period;
        bytes32 h = hashOf(p);
        uint256 total = spentInPeriod[h][periodStart] + value;
        if (total > p.allowance) revert ISpendPermissionManager.ExceededSpendPermission(total, p.allowance);
        spentInPeriod[h][periodStart] = total;
        IERC20(p.token).transferFrom(p.account, p.spender, value);
    }
}
