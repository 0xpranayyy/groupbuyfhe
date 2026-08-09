// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint32, ebool, InEuint32} from "@fhenixprotocol/cofhe-contracts/FHE.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title StackUp — a single sealed-bid group buy with FHE-discovered uniform clearing price.
/// @notice Bidders submit encrypted (maxPrice, quantity) in "credits" (an abstract price unit;
///         actual ETH is credits * WEI_PER_CREDIT). The contract never decrypts individual bids.
///         It only ever reveals, per price tier, whether aggregate qualifying demand hit the
///         seller's minimum — and, if some tier did, the single clearing price. If no tier
///         clears, the deal dissolves and every bidder gets a full refund; nothing is revealed.
contract StackUp is ReentrancyGuard {
    enum Status {
        Open,
        Evaluating,
        Cleared,
        Dissolved
    }

    struct Bid {
        bool exists;
        euint32 maxPrice;
        euint32 quantity;
        euint32 owed; // credits owed at the clearing price; 0 until Cleared
        bool claimed;
    }

    address public immutable seller;
    uint32[] public priceTiers; // ascending, in credits
    uint32 public immutable minQualifyingQty; // units
    uint32 public immutable depositCapCredits; // per-bidder escrow ceiling, in credits
    uint256 public immutable weiPerCredit;
    uint256 public immutable biddingDeadline;
    // Hard cap on bidders: evaluate()/finalize() cost O(tiers x bidders) FHE ops in one tx, so an
    // unbounded bidder count risks exceeding the block gas limit and bricking the deal permanently.
    // See scripts/gas-benchmark.ts and scripts/live-multi-bidder-gas.ts for sizing.
    uint32 public immutable maxBidders;
    // How long after clearing bidders have to claim before the seller can force-withdraw the
    // remainder. Without this, one bidder who never claims blocks withdrawProceeds() forever.
    uint256 public immutable claimWindow;
    // Per-bidder ceiling on encrypted quantity, sized so that top tierPrice * maxQuantityPerBidder *
    // maxBidders can never exceed type(uint32).max. FHE arithmetic on euint32 wraps on overflow
    // (no revert), so an unbounded quantity would let a bidder pick a value that wraps their own
    // cost down to near-zero while still counting fully (or worse) toward tier demand. Every
    // stored quantity is clamped to this at submission time, so evaluate()/finalize() never need
    // to think about it again.
    uint32 public immutable maxQuantityPerBidder;

    uint8 private constant MAX_PRICE_TIERS = 8; // matches the frontend's fixed tier-hook limit

    Status public status;
    uint32 public clearingPrice; // credits; valid only when status == Cleared
    uint8 public clearingTierIndex;
    uint256 public claimDeadline; // set once status becomes Cleared

    mapping(address => Bid) public bids;
    address[] public bidders;

    mapping(uint256 => ebool) private tierCleared;
    uint8 public tierCount;

    mapping(address => uint32) private pendingClaimCredits;
    mapping(address => ebool) private pendingClaimMatch;
    mapping(address => bool) private hasPendingClaim;

    event BidSubmitted(address indexed bidder);
    event Evaluated();
    event Cleared(uint32 clearingPrice, uint8 tierIndex);
    event Dissolved();
    event ClaimRequested(address indexed bidder, uint32 claimedCredits);
    event Claimed(address indexed bidder, uint256 refundWei);
    event ProceedsWithdrawn(uint256 amountWei);

    constructor(
        uint32[] memory _priceTiers,
        uint32 _minQualifyingQty,
        uint32 _depositCapCredits,
        uint256 _weiPerCredit,
        uint256 _biddingDeadline,
        uint32 _maxBidders,
        uint256 _claimWindow
    ) {
        require(_priceTiers.length > 0, "no tiers");
        require(_priceTiers.length <= MAX_PRICE_TIERS, "too many tiers");
        for (uint256 i = 1; i < _priceTiers.length; i++) {
            require(_priceTiers[i] > _priceTiers[i - 1], "tiers must ascend");
        }
        require(_minQualifyingQty > 0, "minQualifyingQty=0");
        require(_depositCapCredits >= _priceTiers[_priceTiers.length - 1], "deposit cap too low");
        require(_weiPerCredit > 0, "weiPerCredit=0");
        require(
            uint256(_depositCapCredits) <= type(uint256).max / _weiPerCredit,
            "depositWei overflow"
        );
        require(_biddingDeadline > block.timestamp, "deadline in past");
        require(_maxBidders > 0, "maxBidders=0");
        require(_claimWindow > 0, "claimWindow=0");

        seller = msg.sender;
        priceTiers = _priceTiers;
        minQualifyingQty = _minQualifyingQty;
        depositCapCredits = _depositCapCredits;
        weiPerCredit = _weiPerCredit;
        biddingDeadline = _biddingDeadline;
        maxBidders = _maxBidders;
        claimWindow = _claimWindow;

        uint256 safeMaxQty = uint256(type(uint32).max) /
            (uint256(_priceTiers[_priceTiers.length - 1]) * uint256(_maxBidders));
        require(safeMaxQty > 0, "tiers/maxBidders too large for a safe quantity bound");
        maxQuantityPerBidder = uint32(safeMaxQty);

        status = Status.Open;
    }

    function depositWei() public view returns (uint256) {
        return uint256(depositCapCredits) * weiPerCredit;
    }

    function priceTiersLength() external view returns (uint256) {
        return priceTiers.length;
    }

    function biddersLength() external view returns (uint256) {
        return bidders.length;
    }

    /// @notice Ciphertext handle for tier k's cleared flag, so a client can request its
    ///         decryption (cofhejs decryptForTx) after evaluate() runs.
    function tierClearedHandle(uint256 k) external view returns (ebool) {
        return tierCleared[k];
    }

    /// @notice Ciphertext handle for a bidder's pending claim-match flag, so they can request
    ///         its decryption (cofhejs decryptForTx) after requestSettledClaim().
    function pendingClaimMatchHandle(address bidder) external view returns (ebool) {
        return pendingClaimMatch[bidder];
    }

    /// @notice Submit a sealed bid. Every bidder escrows the same fixed deposit regardless of
    ///         their real bid, so the deposit amount itself reveals nothing.
    function submitBid(InEuint32 calldata inMaxPrice, InEuint32 calldata inQuantity) external payable {
        require(status == Status.Open, "not open");
        require(block.timestamp < biddingDeadline, "bidding closed");
        require(msg.value == depositWei(), "wrong deposit");
        require(!bids[msg.sender].exists, "already bid");
        require(bidders.length < maxBidders, "bidder cap reached");

        euint32 maxPrice = FHE.asEuint32(inMaxPrice);
        // Clamp to maxQuantityPerBidder so no later multiplication (finalize()'s cost, or the
        // running tier-total sum in evaluate()) can wrap around type(uint32).max.
        euint32 quantity = FHE.min(FHE.asEuint32(inQuantity), FHE.asEuint32(uint256(maxQuantityPerBidder)));
        FHE.allowThis(maxPrice);
        FHE.allowThis(quantity);
        FHE.allowSender(maxPrice);
        FHE.allowSender(quantity);

        bids[msg.sender] = Bid({exists: true, maxPrice: maxPrice, quantity: quantity, owed: FHE.asEuint32(0), claimed: false});
        bidders.push(msg.sender);
        emit BidSubmitted(msg.sender);
    }

    /// @notice Closes bidding and computes, per tier, whether qualifying demand hit the minimum —
    ///         homomorphically, without ever summing or exposing individual bids. Permissionless
    ///         (anyone can call once the deadline passes) so an absent seller can't strand bidder
    ///         funds by simply not showing up. Each tier's pass/fail flag is marked publicly
    ///         decryptable so anyone can push its decryption on-chain (via the CoFHE client's
    ///         decryptForTx) before calling finalize().
    function evaluate() external {
        require(status == Status.Open, "not open");
        require(block.timestamp >= biddingDeadline, "bidding still open");
        require(bidders.length > 0, "no bids");

        status = Status.Evaluating;

        euint32 zero = FHE.asEuint32(0);
        euint32 minQty = FHE.asEuint32(uint256(minQualifyingQty));
        uint256 n = priceTiers.length;

        for (uint256 k = 0; k < n; k++) {
            euint32 tierPrice = FHE.asEuint32(uint256(priceTiers[k]));
            euint32 tierTotal = zero;
            for (uint256 i = 0; i < bidders.length; i++) {
                Bid storage b = bids[bidders[i]];
                ebool qualifies = FHE.gte(b.maxPrice, tierPrice);
                tierTotal = FHE.add(tierTotal, FHE.select(qualifies, b.quantity, zero));
            }
            ebool cleared = FHE.gte(tierTotal, minQty);
            FHE.allowPublic(cleared);
            tierCleared[k] = cleared;
        }

        tierCount = uint8(n);
        emit Evaluated();
    }

    /// @notice After a client has fetched each tier's cleared-flag decryption off-chain (cofhejs
    ///         decryptForTx), post those signed results on-chain and settle at the highest tier
    ///         that cleared (or dissolve if none did). Demand is monotonically non-increasing in
    ///         price, so the highest cleared tier index is the market clearing price under the
    ///         "maximize price subject to still clearing" rule. FHE.publishDecryptResult verifies
    ///         each signature against the threshold network's key, so a caller can't lie here.
    function finalize(bool[] calldata tierResults, bytes[] calldata signatures) external {
        require(status == Status.Evaluating, "not evaluating");
        require(tierResults.length == tierCount && signatures.length == tierCount, "bad input length");

        int256 winningTier = -1;
        for (uint256 k = 0; k < tierCount; k++) {
            FHE.publishDecryptResult(tierCleared[k], tierResults[k], signatures[k]);
            if (tierResults[k]) {
                winningTier = int256(k);
            }
        }

        if (winningTier == -1) {
            status = Status.Dissolved;
            emit Dissolved();
            return;
        }

        clearingTierIndex = uint8(uint256(winningTier));
        clearingPrice = priceTiers[uint256(winningTier)];
        status = Status.Cleared;
        claimDeadline = block.timestamp + claimWindow;

        euint32 clearingPriceEnc = FHE.asEuint32(uint256(clearingPrice));
        euint32 cap = FHE.asEuint32(uint256(depositCapCredits));
        for (uint256 i = 0; i < bidders.length; i++) {
            address bidder = bidders[i];
            Bid storage b = bids[bidder];
            ebool qualifies = FHE.gte(b.maxPrice, clearingPriceEnc);
            euint32 cost = FHE.mul(clearingPriceEnc, b.quantity);
            // Clamp to the deposit cap so a bidder can never end up owing more than they
            // escrowed, regardless of what quantity they encrypted.
            euint32 owed = FHE.select(qualifies, FHE.min(cost, cap), FHE.asEuint32(0));
            b.owed = owed;
            FHE.allowThis(owed);
            FHE.allow(owed, bidder);
        }

        emit Cleared(clearingPrice, clearingTierIndex);
    }

    /// @notice Dissolved-deal path: no FHE decryption needed, every bidder gets their full
    ///         fixed deposit back immediately.
    function claimDissolvedRefund() external nonReentrant {
        require(status == Status.Dissolved, "not dissolved");
        Bid storage b = bids[msg.sender];
        require(b.exists, "no bid");
        require(!b.claimed, "already claimed");

        b.claimed = true;
        uint256 refund = depositWei();
        (bool ok, ) = msg.sender.call{value: refund}("");
        require(ok, "refund failed");
        emit Claimed(msg.sender, refund);
    }

    /// @notice Step 1 of the cleared-deal claim: the bidder privately unseals their own `owed`
    ///         value off-chain (cofhejs decryptForView) and submits it here. The contract checks
    ///         it homomorphically and grants the bidder decrypt access to that one match flag —
    ///         it does not yet pay out. Must be called before the claim window closes.
    function requestSettledClaim(uint32 claimedCredits) external {
        require(status == Status.Cleared, "not cleared");
        require(block.timestamp < claimDeadline, "claim window closed");
        Bid storage b = bids[msg.sender];
        require(b.exists, "no bid");
        require(!b.claimed, "already claimed");
        require(claimedCredits <= depositCapCredits, "exceeds deposit cap");

        ebool matches = FHE.eq(b.owed, FHE.asEuint32(uint256(claimedCredits)));
        FHE.allow(matches, msg.sender);
        pendingClaimMatch[msg.sender] = matches;
        pendingClaimCredits[msg.sender] = claimedCredits;
        hasPendingClaim[msg.sender] = true;
        emit ClaimRequested(msg.sender, claimedCredits);
    }

    /// @notice Step 2: once a client has fetched the match-flag decryption from
    ///         requestSettledClaim off-chain (cofhejs decryptForTx), post it here and pay out
    ///         the deposit minus the confirmed owed amount. Must finish before the claim window
    ///         closes — after that, unclaimed refunds are forfeited to the seller's withdraw.
    function finalizeSettledClaim(bool isMatch, bytes calldata signature) external nonReentrant {
        require(status == Status.Cleared, "not cleared");
        require(block.timestamp < claimDeadline, "claim window closed");
        Bid storage b = bids[msg.sender];
        require(b.exists, "no bid");
        require(!b.claimed, "already claimed");
        require(hasPendingClaim[msg.sender], "no pending claim");

        FHE.publishDecryptResult(pendingClaimMatch[msg.sender], isMatch, signature);
        require(isMatch, "claimed amount incorrect");

        b.claimed = true;
        hasPendingClaim[msg.sender] = false;
        uint256 refund = uint256(depositCapCredits - pendingClaimCredits[msg.sender]) * weiPerCredit;
        (bool ok, ) = msg.sender.call{value: refund}("");
        require(ok, "refund failed");
        emit Claimed(msg.sender, refund);
    }

    /// @notice Seller sweeps proceeds once every bidder has claimed, or once the claim window has
    ///         passed — whichever comes first. The deadline fallback exists so a single bidder who
    ///         never claims can't block the seller's withdrawal forever; anyone who wants their
    ///         refund needs to claim it before the window closes.
    function withdrawProceeds() external nonReentrant {
        require(msg.sender == seller, "only seller");
        require(status == Status.Cleared, "not cleared");
        if (block.timestamp < claimDeadline) {
            for (uint256 i = 0; i < bidders.length; i++) {
                require(bids[bidders[i]].claimed, "pending claims");
            }
        }
        uint256 amount = address(this).balance;
        require(amount > 0, "nothing to withdraw");
        (bool ok, ) = seller.call{value: amount}("");
        require(ok, "withdraw failed");
        emit ProceedsWithdrawn(amount);
    }
}
