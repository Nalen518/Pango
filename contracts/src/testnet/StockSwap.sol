// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IB20Asset} from "base-std/interfaces/IB20Asset.sol";
import {IStockSwap} from "../interfaces/IStockSwap.sol";

/// Test router (API-CONTRACT §3.4): a fixed-price desk that trades tUSDC against our test B20 stocks from its own
/// inventory. Market price = setPrice × (1 + premium); the premium applies both ways, like a market that drifted
/// away from the reference feed. Prices are USDC per UI share, 8 decimals.
contract StockSwap is IStockSwap, Ownable {
    using SafeERC20 for IERC20;

    address public immutable usdc;
    mapping(address stock => uint256) public price8;
    int256 public premiumBps;

    event PriceSet(address indexed stock, uint256 price8);
    event PremiumSet(int256 premiumBps);
    event Swapped(address indexed trader, address indexed tokenIn, address indexed tokenOut, uint256 amountIn, uint256 amountOut);

    error UnsupportedPair(address tokenIn, address tokenOut);
    error InsufficientOutput(uint256 amountOut, uint256 minAmountOut);
    error InvalidPremium(int256 premiumBps);

    constructor(address owner_, address usdc_) Ownable(owner_) {
        usdc = usdc_;
    }

    function setPrice(address stock, uint256 p8) external onlyOwner {
        price8[stock] = p8;
        emit PriceSet(stock, p8);
    }

    /// +400 = SetPremium(4%), negative = discount.
    function setPremiumBps(int256 bps) external onlyOwner {
        if (bps <= -10_000) revert InvalidPremium(bps);
        premiumBps = bps;
        emit PremiumSet(bps);
    }

    function quote(address tokenIn, address tokenOut, uint256 amountIn) public view returns (uint256) {
        if (tokenIn == usdc && price8[tokenOut] != 0) {
            IB20Asset stock = IB20Asset(tokenOut);
            // usdc6 × 1e2 → 8 decimals; shares in the stock's own decimals; raw via the B20 multiplier
            uint256 ui = amountIn * 1e2 * (10 ** stock.decimals()) / _marketPrice8(tokenOut);
            return stock.fromUIAmount(ui);
        }
        if (tokenOut == usdc && price8[tokenIn] != 0) {
            IB20Asset stock = IB20Asset(tokenIn);
            uint256 ui = stock.toUIAmount(amountIn);
            return ui * _marketPrice8(tokenIn) / (10 ** stock.decimals()) / 1e2;
        }
        revert UnsupportedPair(tokenIn, tokenOut);
    }

    function swapExactIn(address tokenIn, address tokenOut, uint256 amountIn, uint256 minAmountOut)
        external
        virtual
        returns (uint256 amountOut)
    {
        amountOut = quote(tokenIn, tokenOut, amountIn);
        if (amountOut < minAmountOut) revert InsufficientOutput(amountOut, minAmountOut);
        IERC20(tokenIn).safeTransferFrom(msg.sender, address(this), amountIn);
        IERC20(tokenOut).safeTransfer(msg.sender, amountOut);
        emit Swapped(msg.sender, tokenIn, tokenOut, amountIn, amountOut);
    }

    function _marketPrice8(address stock) internal view returns (uint256) {
        return uint256(int256(price8[stock]) * (10_000 + premiumBps) / 10_000);
    }
}
