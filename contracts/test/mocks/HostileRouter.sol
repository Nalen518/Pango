// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {StockSwap} from "../../src/testnet/StockSwap.sol";

/// TEST ONLY. A dishonest router: quotes honestly but can take less input than approved, deliver less output than
/// it quoted, or call back into the guard. The guard must still leave nothing behind and never overpay.
contract HostileRouter is StockSwap {
    enum Mode {
        HONEST,
        UNDER_PULL, // takes half the input, delivers the full quote
        UNDER_DELIVER, // takes the full input, delivers half the quote
        REENTER // calls `target` with `payload` mid-swap
    }

    Mode public mode;
    address public target;
    bytes public payload;

    constructor(address owner_, address usdc_) StockSwap(owner_, usdc_) {}

    function setMode(Mode m, address target_, bytes calldata payload_) external {
        (mode, target, payload) = (m, target_, payload_);
    }

    function swapExactIn(address tokenIn, address tokenOut, uint256 amountIn, uint256 minAmountOut)
        external
        override
        returns (uint256 amountOut)
    {
        amountOut = quote(tokenIn, tokenOut, amountIn);
        if (amountOut < minAmountOut) revert InsufficientOutput(amountOut, minAmountOut);
        if (mode == Mode.REENTER) {
            (bool ok, bytes memory ret) = target.call(payload);
            if (!ok) {
                assembly {
                    revert(add(ret, 32), mload(ret))
                }
            }
        }
        uint256 pulled = mode == Mode.UNDER_PULL ? amountIn / 2 : amountIn;
        uint256 sent = mode == Mode.UNDER_DELIVER ? amountOut / 2 : amountOut;
        IERC20(tokenIn).transferFrom(msg.sender, address(this), pulled);
        IERC20(tokenOut).transfer(msg.sender, sent);
        return sent;
    }
}
