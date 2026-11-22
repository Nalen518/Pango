// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// The router PangoGuard trades through (API-CONTRACT §3.4).
interface IStockSwap {
    function quote(address tokenIn, address tokenOut, uint256 amountIn) external view returns (uint256 amountOut);
    function swapExactIn(address tokenIn, address tokenOut, uint256 amountIn, uint256 minAmountOut)
        external
        returns (uint256 amountOut);
}
