// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {IB20Asset} from "base-std/interfaces/IB20Asset.sol";
import {ISpendPermissionManager} from "./interfaces/ISpendPermissionManager.sol";
import {AggregatorV3Interface} from "./interfaces/AggregatorV3Interface.sol";
import {IStockSwap} from "./interfaces/IStockSwap.sol";

/// @title PangoGuard
/// @notice One guard for every account (API-CONTRACT §2). It never holds user funds between transactions: each
/// trade pulls the input from the owner's Base Account through Coinbase's SpendPermissionManager, swaps through
/// the router and sends the output back to the owner in the same transaction.
/// Non-upgradeable; no delegatecall; the only external calls are the router, the tokens, the feeds (views) and
/// SpendPermissionManager.spend (SRD NFR-1).
///
/// Units: USDC 6 decimals, feeds 8 decimals (USDC per UI share), B20 amounts in the token's own decimals.
/// Every price inside the guard and in error arguments is 18 decimals, USDC per UI share (D7).
contract PangoGuard is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Side {
        BUY,
        SELL
    }

    struct StockConfig {
        bool allowed;
        address feed;
        uint16 bandBps;
        uint16 staleBandBps;
        uint32 maxStaleness;
        uint32 hardStaleLimit;
        uint256 maxShares;
        uint32 corporateActionWindow;
    }

    struct Mandate {
        uint256 perTradeCapUsd;
        uint256 dailyCapUsd;
        uint256 dailySellCapUsd;
    }

    struct Bounds {
        uint16 minBps;
        uint16 maxBps;
    }

    struct Tolerance {
        uint16 toleranceBps;
        uint16 driftTriggerBps;
    }

    /// UTC-day counters, reset lazily on the first trade of a new day.
    struct DayCounter {
        uint64 day;
        uint256 spent;
        uint256 sold;
    }

    /// What the pre-swap checks read, carried to the post-swap checks.
    struct Px {
        uint256 oracle; // 18 dec
        uint256 limit; // max buy price or min sell price, 18 dec
        uint256 feedAge;
        uint8 decimals;
    }

    uint256 private constant BPS = 10_000;

    address public immutable usdc;
    address public immutable spendPermissionManager;
    address public router;

    mapping(address account => address) public agentOf;
    mapping(address account => bool) public paused;
    mapping(address account => Mandate) public mandate;
    mapping(address account => Tolerance) public tolerance;
    mapping(address account => uint32) public targetsCooldown;
    mapping(address account => bytes32) public researchHash;
    mapping(address account => uint256) public lastTargetsAt;
    mapping(address account => mapping(address token => Bounds)) public weightBounds;
    mapping(address account => mapping(address token => uint16)) public targetBps;

    mapping(address account => mapping(address token => StockConfig)) private _cfg;
    mapping(address account => address[]) private _stocks;
    mapping(address account => DayCounter) private _day;

    // ---- errors (API-CONTRACT §2.4) ----
    error NotAgentOf(address caller, address account);
    error WrongPermission();
    error AccountPaused(address account);
    error TokenNotAllowed(address token);
    error ExceedsPerTradeCap(uint256 usdcIn, uint256 cap);
    error ExceedsDailyCap(uint256 spentAfter, uint256 cap);
    error ExceedsDailySellCap(uint256 soldAfter, uint256 cap);
    error InvalidFeedAnswer(int256 answer);
    error StaleOracle(uint256 feedAge, uint256 limit);
    error CorporateActionPending(uint256 effectiveAt);
    error AboveFairValue(uint256 paidPrice, uint256 maxPrice);
    error BelowFairValue(uint256 receivedPrice, uint256 minPrice);
    error ExceedsShareCap(uint256 sharesAfter, uint256 maxShares);
    error TargetOutOfBounds(address token, uint16 weightBps);
    error OvershootsTarget(address token, uint256 weightAfterBps, uint256 targetBps);
    error TargetsCooldown(uint256 readyAt);
    error LengthMismatch(uint256 tokens, uint256 weights);
    error ZeroResearchHash();
    error ZeroAddress();
    error InvalidBounds(uint16 minBps, uint16 maxBps);
    error InvalidFeed(address feed);

    // ---- events (API-CONTRACT §2.5) ----
    event AgentSet(address indexed account, address indexed agent);
    event MandateUpdated(address indexed account, uint256 perTradeCapUsd, uint256 dailyCapUsd, uint256 dailySellCapUsd);
    event StockConfigured(address indexed account, address indexed token, StockConfig cfg);
    event WeightBoundsUpdated(address indexed account, address indexed token, uint16 minBps, uint16 maxBps);
    event ToleranceUpdated(address indexed account, uint16 toleranceBps, uint16 driftTriggerBps);
    event TargetsCooldownUpdated(address indexed account, uint32 cooldownSeconds);
    event AccountPausedSet(address indexed account, bool paused);
    event TradeExecuted(
        address indexed account,
        address indexed token,
        Side side,
        uint256 usdcAmount,
        uint256 rawAmount,
        uint256 sharesAfter,
        uint256 oraclePrice,
        uint256 feedAge
    );
    event TargetsSet(address indexed account, bytes32 indexed researchHash, address[] tokens, uint16[] weightsBps);
    event RouterChanged(address indexed oldRouter, address indexed newRouter);

    constructor(address admin, address usdc_, address router_, address spendPermissionManager_) Ownable(admin) {
        if (usdc_ == address(0) || router_ == address(0) || spendPermissionManager_ == address(0)) {
            revert ZeroAddress();
        }
        usdc = usdc_;
        router = router_;
        spendPermissionManager = spendPermissionManager_;
        emit RouterChanged(address(0), router_);
    }

    // =====================================================================================
    // Account setters: msg.sender is the owner's Base Account
    // =====================================================================================

    function setAgent(address agent) external {
        if (agent == address(0)) revert ZeroAddress();
        agentOf[msg.sender] = agent;
        emit AgentSet(msg.sender, agent);
    }

    function setMandate(uint256 perTradeCapUsd, uint256 dailyCapUsd, uint256 dailySellCapUsd) external {
        mandate[msg.sender] = Mandate(perTradeCapUsd, dailyCapUsd, dailySellCapUsd);
        emit MandateUpdated(msg.sender, perTradeCapUsd, dailyCapUsd, dailySellCapUsd);
    }

    function configureStock(address token, StockConfig calldata cfg) external {
        if (token == address(0) || cfg.feed == address(0)) revert ZeroAddress();
        // every price in the guard assumes an 8-decimal feed (x 1e10 to 18 decimals); another scale would make the
        // fair-price check meaningless
        if (AggregatorV3Interface(cfg.feed).decimals() != 8) revert InvalidFeed(cfg.feed);
        // a band over 100% would underflow the sell min price
        if (cfg.bandBps > BPS || cfg.staleBandBps > BPS) revert InvalidBounds(cfg.bandBps, cfg.staleBandBps);
        // feed is never zero once configured, so a zero feed means "first time": add it to the account's list
        if (_cfg[msg.sender][token].feed == address(0)) _stocks[msg.sender].push(token);
        _cfg[msg.sender][token] = cfg;
        emit StockConfigured(msg.sender, token, cfg);
    }

    function setWeightBounds(address token, uint16 minBps, uint16 maxBps) external {
        if (minBps > maxBps || maxBps > BPS) revert InvalidBounds(minBps, maxBps);
        weightBounds[msg.sender][token] = Bounds(minBps, maxBps);
        emit WeightBoundsUpdated(msg.sender, token, minBps, maxBps);
    }

    function setTolerance(uint16 toleranceBps, uint16 driftTriggerBps) external {
        tolerance[msg.sender] = Tolerance(toleranceBps, driftTriggerBps);
        emit ToleranceUpdated(msg.sender, toleranceBps, driftTriggerBps);
    }

    function setTargetsCooldown(uint32 cooldownSeconds) external {
        targetsCooldown[msg.sender] = cooldownSeconds;
        emit TargetsCooldownUpdated(msg.sender, cooldownSeconds);
    }

    function setPaused(bool paused_) external {
        paused[msg.sender] = paused_;
        emit AccountPausedSet(msg.sender, paused_);
    }

    // =====================================================================================
    // Admin: can change the router, can never move user funds
    // =====================================================================================

    function setRouter(address router_) external onlyOwner {
        if (router_ == address(0)) revert ZeroAddress();
        emit RouterChanged(router, router_);
        router = router_;
    }

    /// The admin can change the router but must never give the role up: with no admin a broken router could never be
    /// replaced. Reverts with OZ's own OwnableInvalidOwner, so the ABI gains no new error.
    function renounceOwnership() public override onlyOwner {
        revert OwnableInvalidOwner(address(0));
    }

    // =====================================================================================
    // Agent of an account
    // =====================================================================================

    /// Buy `token` with `usdcIn` USDC pulled from `usdcPermission.account`. Check order: API-CONTRACT §2.3.
    function buy(ISpendPermissionManager.SpendPermission calldata usdcPermission, address token, uint256 usdcIn)
        external
        nonReentrant
        returns (uint256 rawOut)
    {
        address account = usdcPermission.account;
        if (msg.sender != agentOf[account]) revert NotAgentOf(msg.sender, account);
        if (usdcPermission.spender != address(this) || usdcPermission.token != usdc) revert WrongPermission();
        (bytes memory err, Px memory px) = _buyPre(account, token, usdcIn);
        _bubble(err);

        IERC20 stock = IERC20(token);
        uint256 usdcBefore = IERC20(usdc).balanceOf(address(this));
        uint256 rawBefore = stock.balanceOf(address(this));

        ISpendPermissionManager(spendPermissionManager).spend(usdcPermission, SafeCast.toUint160(usdcIn));
        IERC20(usdc).forceApprove(router, usdcIn);
        // minAmountOut = 0 on purpose: the band is enforced below from the measured balances, so a bad price always
        // reverts with AboveFairValue(paidPrice, maxPrice) and never with a router error (FR-V6).
        IStockSwap(router).swapExactIn(usdc, token, usdcIn, 0);
        IERC20(usdc).forceApprove(router, 0);

        rawOut = stock.balanceOf(address(this)) - rawBefore;
        uint256 usdcLeft = IERC20(usdc).balanceOf(address(this)) - usdcBefore; // router took less than allowed
        uint256 usdcPaid = usdcIn - usdcLeft;

        // deliver everything back to the account: the guard ends the call holding what it held before
        stock.safeTransfer(account, rawOut);
        if (usdcLeft != 0) IERC20(usdc).safeTransfer(account, usdcLeft);

        uint256 sharesAfter = IB20Asset(token).balanceOfUI(account);
        _bubble(
            _buyPost(
                account,
                token,
                px,
                usdcPaid,
                IB20Asset(token).toUIAmount(rawOut),
                IERC20(usdc).balanceOf(account),
                sharesAfter
            )
        );

        _rollDay(account).spent += usdcPaid;
        emit TradeExecuted(account, token, Side.BUY, usdcPaid, rawOut, sharesAfter, px.oracle, px.feedAge);
    }

    /// Sell `rawIn` raw units of `token` pulled from `stockPermission.account` for USDC.
    function sell(ISpendPermissionManager.SpendPermission calldata stockPermission, address token, uint256 rawIn)
        external
        nonReentrant
        returns (uint256 usdcOut)
    {
        address account = stockPermission.account;
        if (msg.sender != agentOf[account]) revert NotAgentOf(msg.sender, account);
        if (stockPermission.spender != address(this) || stockPermission.token != token) revert WrongPermission();
        (bytes memory err, Px memory px, uint256 value6) = _sellPre(account, token, rawIn);
        _bubble(err);

        IERC20 stock = IERC20(token);
        uint256 usdcBefore = IERC20(usdc).balanceOf(address(this));
        uint256 rawBefore = stock.balanceOf(address(this));

        ISpendPermissionManager(spendPermissionManager).spend(stockPermission, SafeCast.toUint160(rawIn));
        stock.forceApprove(router, rawIn);
        IStockSwap(router).swapExactIn(token, usdc, rawIn, 0); // see buy: the guard enforces the band itself
        stock.forceApprove(router, 0);

        usdcOut = IERC20(usdc).balanceOf(address(this)) - usdcBefore;
        uint256 rawLeft = stock.balanceOf(address(this)) - rawBefore;
        uint256 rawSold = rawIn - rawLeft;

        IERC20(usdc).safeTransfer(account, usdcOut);
        if (rawLeft != 0) stock.safeTransfer(account, rawLeft);

        uint256 sharesAfter = IB20Asset(token).balanceOfUI(account);
        _bubble(
            _sellPost(
                account,
                token,
                px,
                usdcOut,
                IB20Asset(token).toUIAmount(rawSold),
                IERC20(usdc).balanceOf(account),
                sharesAfter
            )
        );

        _rollDay(account).sold += value6;
        emit TradeExecuted(account, token, Side.SELL, usdcOut, rawSold, sharesAfter, px.oracle, px.feedAge);
    }

    /// Commit portfolio targets for `account` (SRD FR-V11). Configured stocks missing from `tokens` get target 0.
    function setTargets(address account, address[] calldata tokens, uint16[] calldata weightsBps, bytes32 hash)
        external
    {
        if (msg.sender != agentOf[account]) revert NotAgentOf(msg.sender, account);
        if (paused[account]) revert AccountPaused(account);
        uint256 readyAt = lastTargetsAt[account] + targetsCooldown[account];
        if (block.timestamp < readyAt) revert TargetsCooldown(readyAt);
        if (tokens.length != weightsBps.length) revert LengthMismatch(tokens.length, weightsBps.length);
        if (hash == bytes32(0)) revert ZeroResearchHash();

        address[] storage list = _stocks[account];
        for (uint256 i; i < list.length; i++) {
            targetBps[account][list[i]] = 0;
        }
        uint256 sum;
        for (uint256 i; i < tokens.length; i++) {
            Bounds memory b = weightBounds[account][tokens[i]];
            uint16 w = weightsBps[i];
            sum += w;
            if (w < b.minBps || w > b.maxBps || sum > BPS) revert TargetOutOfBounds(tokens[i], w);
            targetBps[account][tokens[i]] = w;
        }
        for (uint256 i; i < list.length; i++) {
            if (targetBps[account][list[i]] == 0 && weightBounds[account][list[i]].minBps > 0) {
                revert TargetOutOfBounds(list[i], 0);
            }
        }

        researchHash[account] = hash;
        lastTargetsAt[account] = block.timestamp;
        emit TargetsSet(account, hash, tokens, weightsBps);
    }

    // =====================================================================================
    // Views
    // =====================================================================================

    /// Would `buy` pass right now? 0x00000000 = yes (D8). Runs the same checks as `buy`, using the router's
    /// quote in place of the swap. Permission and agent checks are not part of the preview.
    function previewBuy(address account, address token, uint256 usdcIn)
        external
        view
        returns (bytes4 errorSelector, uint256 maxPrice, uint256 feedAge)
    {
        (bytes memory err, Px memory px) = _buyPre(account, token, usdcIn);
        if (err.length == 0) {
            uint256 rawOut = IStockSwap(router).quote(usdc, token, usdcIn);
            uint256 usdcBal = IERC20(usdc).balanceOf(account);
            err = _buyPost(
                account,
                token,
                px,
                usdcIn,
                IB20Asset(token).toUIAmount(rawOut),
                usdcBal > usdcIn ? usdcBal - usdcIn : 0,
                IB20Asset(token).balanceOfUI(account) + IB20Asset(token).toUIAmount(rawOut)
            );
        }
        return (bytes4(err), px.limit, px.feedAge);
    }

    function previewSell(address account, address token, uint256 rawIn)
        external
        view
        returns (bytes4 errorSelector, uint256 minPrice, uint256 feedAge)
    {
        (bytes memory err, Px memory px,) = _sellPre(account, token, rawIn);
        if (err.length == 0) {
            uint256 usdcOut = IStockSwap(router).quote(token, usdc, rawIn);
            uint256 uiIn = IB20Asset(token).toUIAmount(rawIn);
            uint256 uiBal = IB20Asset(token).balanceOfUI(account);
            err = _sellPost(
                account,
                token,
                px,
                usdcOut,
                uiIn,
                IERC20(usdc).balanceOf(account) + usdcOut,
                uiBal > uiIn ? uiBal - uiIn : 0
            );
        }
        return (bytes4(err), px.limit, px.feedAge);
    }

    function spentToday(address account) public view returns (uint256) {
        DayCounter storage d = _day[account];
        return d.day == _today() ? d.spent : 0;
    }

    function soldToday(address account) public view returns (uint256) {
        DayCounter storage d = _day[account];
        return d.day == _today() ? d.sold : 0;
    }

    /// 18-decimal USD value of the account's wallet: USDC + every configured stock at its feed (FR-V12).
    function portfolioValue(address account) external view returns (uint256 usdValue18) {
        (usdValue18,) = _valuation(account, address(0), IERC20(usdc).balanceOf(account), 0);
    }

    function weightOf(address account, address token) public view returns (uint16 weightBps) {
        return uint16(
            _weightWith(account, token, IERC20(usdc).balanceOf(account), IB20Asset(token).balanceOfUI(account))
        );
    }

    function stockConfig(address account, address token) external view returns (StockConfig memory) {
        return _cfg[account][token];
    }

    function stocks(address account) external view returns (address[] memory) {
        return _stocks[account];
    }

    // =====================================================================================
    // Checks. Each returns the ABI-encoded custom error (empty = pass) so the real call and its preview can never
    // disagree on which error comes first: the trade reverts with the bytes, the preview returns their selector.
    // =====================================================================================

    /// Buy steps 1 (pause) to 5.
    function _buyPre(address account, address token, uint256 usdcIn)
        internal
        view
        returns (bytes memory err, Px memory px)
    {
        if (paused[account]) return (abi.encodeWithSelector(AccountPaused.selector, account), px);
        StockConfig memory c = _cfg[account][token];
        if (!c.allowed) return (abi.encodeWithSelector(TokenNotAllowed.selector, token), px);
        Mandate memory m = mandate[account];
        if (usdcIn > m.perTradeCapUsd) {
            return (abi.encodeWithSelector(ExceedsPerTradeCap.selector, usdcIn, m.perTradeCapUsd), px);
        }
        uint256 spentAfter = spentToday(account) + usdcIn;
        if (spentAfter > m.dailyCapUsd) {
            return (abi.encodeWithSelector(ExceedsDailyCap.selector, spentAfter, m.dailyCapUsd), px);
        }
        uint256 band;
        (err, px.oracle, px.feedAge, band) = _readFeed(c);
        if (err.length != 0) return (err, px);
        px.limit = px.oracle * (BPS + band) / BPS;
        err = _corporateAction(token, c.corporateActionWindow);
        px.decimals = IB20Asset(token).decimals();
    }

    /// Buy steps 7 to 9, given the amounts and the account's balances after delivery.
    function _buyPost(
        address account,
        address token,
        Px memory px,
        uint256 usdcPaid,
        uint256 uiOut,
        uint256 usdcBalAfter,
        uint256 sharesAfter
    ) internal view returns (bytes memory) {
        uint256 paidPrice = _price18(usdcPaid, uiOut, px.decimals);
        if (paidPrice > px.limit) return abi.encodeWithSelector(AboveFairValue.selector, paidPrice, px.limit);
        uint256 maxShares = _cfg[account][token].maxShares;
        if (sharesAfter > maxShares) return abi.encodeWithSelector(ExceedsShareCap.selector, sharesAfter, maxShares);
        return _targetCheck(account, token, Side.BUY, usdcBalAfter, sharesAfter);
    }

    /// Sell steps 1 (pause), 2, 4, 5 and the daily sell cap. `value6` = rawIn at the oracle price, in USDC.
    function _sellPre(address account, address token, uint256 rawIn)
        internal
        view
        returns (bytes memory err, Px memory px, uint256 value6)
    {
        if (paused[account]) return (abi.encodeWithSelector(AccountPaused.selector, account), px, 0);
        StockConfig memory c = _cfg[account][token];
        if (!c.allowed) return (abi.encodeWithSelector(TokenNotAllowed.selector, token), px, 0);
        uint256 band;
        (err, px.oracle, px.feedAge, band) = _readFeed(c);
        if (err.length != 0) return (err, px, 0);
        px.limit = px.oracle * (BPS - band) / BPS;
        err = _corporateAction(token, c.corporateActionWindow);
        if (err.length != 0) return (err, px, 0);
        px.decimals = IB20Asset(token).decimals();
        // raw → UI shares before any price math (FR-V5); 18-dec price × shares / 10^dec = 18-dec USD → 6-dec USDC
        value6 = IB20Asset(token).toUIAmount(rawIn) * px.oracle / (10 ** px.decimals) / 1e12;
        uint256 soldAfter = soldToday(account) + value6;
        uint256 cap = mandate[account].dailySellCapUsd;
        if (soldAfter > cap) err = abi.encodeWithSelector(ExceedsDailySellCap.selector, soldAfter, cap);
    }

    function _sellPost(
        address account,
        address token,
        Px memory px,
        uint256 usdcOut,
        uint256 uiSold,
        uint256 usdcBalAfter,
        uint256 sharesAfter
    ) internal view returns (bytes memory) {
        // nothing sold → no price to judge; treat as the best price (nothing left the account)
        uint256 receivedPrice = _price18(usdcOut, uiSold, px.decimals);
        if (receivedPrice < px.limit) {
            return abi.encodeWithSelector(BelowFairValue.selector, receivedPrice, px.limit);
        }
        return _targetCheck(account, token, Side.SELL, usdcBalAfter, sharesAfter);
    }

    /// Step 4: feed answer and age. Band = staleBandBps once the feed is older than maxStaleness.
    function _readFeed(StockConfig memory c)
        internal
        view
        returns (bytes memory err, uint256 oracle18, uint256 age, uint256 band)
    {
        (, int256 answer,, uint256 updatedAt,) = AggregatorV3Interface(c.feed).latestRoundData();
        if (answer <= 0) return (abi.encodeWithSelector(InvalidFeedAnswer.selector, answer), 0, 0, 0);
        age = block.timestamp > updatedAt ? block.timestamp - updatedAt : 0;
        if (age > c.hardStaleLimit) {
            return (abi.encodeWithSelector(StaleOracle.selector, age, c.hardStaleLimit), 0, age, 0);
        }
        band = age > c.maxStaleness ? c.staleBandBps : c.bandBps;
        oracle18 = uint256(answer) * 1e10;
    }

    /// Step 5: block only while |now − effectiveAt| < window (D15). effectiveAt keeps its old value after a split
    /// matures, so never test `!= 0` (spike S1).
    function _corporateAction(address token, uint32 window) internal view returns (bytes memory) {
        uint256 eff = IB20Asset(token).effectiveAt();
        uint256 dist = block.timestamp > eff ? block.timestamp - eff : eff - block.timestamp;
        if (dist < window) return abi.encodeWithSelector(CorporateActionPending.selector, eff);
        return "";
    }

    /// Step 9: the traded stock's weight must stay within target ± tolerance. Skipped until targets exist.
    function _targetCheck(address account, address token, Side side, uint256 usdcBal, uint256 shares)
        internal
        view
        returns (bytes memory)
    {
        if (researchHash[account] == bytes32(0)) return "";
        uint256 w = _weightWith(account, token, usdcBal, shares);
        uint256 t = targetBps[account][token];
        uint256 tol = tolerance[account].toleranceBps;
        // `w + tol < t` rather than `w < t - tol`: no underflow when the target is below the tolerance
        if (side == Side.BUY ? w > t + tol : w + tol < t) {
            return abi.encodeWithSelector(OvershootsTarget.selector, token, w, t);
        }
        return "";
    }

    // =====================================================================================
    // Math
    // =====================================================================================

    function _weightWith(address account, address token, uint256 usdcBal, uint256 tokenShares)
        internal
        view
        returns (uint256)
    {
        (uint256 total, uint256 part) = _valuation(account, token, usdcBal, tokenShares);
        return total == 0 ? 0 : part * BPS / total;
    }

    /// Value18 = usdc6 × 1e12 + Σ balanceOfUI × price8 × 1e10 / 10^decimals (spike S5). `token`'s balance is replaced
    /// by `tokenShares` so previews can value the portfolio as it would be after the trade.
    function _valuation(address account, address token, uint256 usdcBal, uint256 tokenShares)
        internal
        view
        returns (uint256 total, uint256 part)
    {
        total = usdcBal * 1e12;
        address[] storage list = _stocks[account];
        for (uint256 i; i < list.length; i++) {
            address s = list[i];
            uint256 shares = s == token ? tokenShares : IB20Asset(s).balanceOfUI(account);
            if (shares == 0) continue;
            (, int256 answer,,,) = AggregatorV3Interface(_cfg[account][s].feed).latestRoundData();
            // a broken feed values that holding at 0 here; trading that stock is blocked by _readFeed anyway
            uint256 v = answer > 0 ? shares * uint256(answer) * 1e10 / (10 ** IB20Asset(s).decimals()) : 0;
            total += v;
            if (s == token) part = v;
        }
    }

    /// 18-dec USDC per UI share for `usdc6` against `shares` (token decimals). No shares → max (fails a buy, passes a sell).
    function _price18(uint256 usdc6, uint256 shares, uint8 dec) internal pure returns (uint256) {
        if (shares == 0) return type(uint256).max;
        return usdc6 * 1e12 * (10 ** dec) / shares;
    }

    /// The account's counters for today, zeroed first if they belong to an earlier UTC day.
    function _rollDay(address account) internal returns (DayCounter storage d) {
        d = _day[account];
        if (d.day != _today()) (d.day, d.spent, d.sold) = (_today(), 0, 0);
    }

    function _today() internal view returns (uint64) {
        return uint64(block.timestamp / 1 days);
    }

    function _bubble(bytes memory err) internal pure {
        if (err.length != 0) {
            assembly {
                revert(add(err, 32), mload(err))
            }
        }
    }
}
