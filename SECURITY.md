# Security

StackUp is a **testnet demo**. It has had adversarial self-review and automated tests, but **not** a
third-party audit. Do not put mainnet / production funds in it without one.

## Threat model (v1)

| Threat | Status |
|--------|--------|
| Bid contents leaked on-chain | Mitigated via client-side FHE encrypt + CoFHE ACL |
| Seller / caller lying about tier outcomes | Mitigated: `FHE.publishDecryptResult` verifies threshold signatures |
| Quantity overflow wrapping `euint32` cost / demand | Mitigated: `maxQuantityPerBidder` clamp at submit |
| Deal bricked by unbounded bidders (gas) | Mitigated: `maxBidders` hard cap |
| Absent seller strands deposits | Mitigated: permissionless `evaluate` / `finalize` |
| One non-claimer blocks seller forever | Mitigated: `claimWindow` then seller force-withdraw |
| Bidder claims after window (forfeiture race) | Mitigated: claims revert with `claim window closed` |
| Reentrancy on ETH payouts | Mitigated: CEI + OpenZeppelin `ReentrancyGuard` |
| Sybil / multi-wallet demand gaming | **Not mitigated** — no identity layer |
| CoFHE / threshold-network compromise | Inherited trust in Fhenix CoFHE |

## Operator checklist before a real deal

1. Run `npm test` and `npm run bench:live-gas` (Arbitrum Sepolia) and set `MAX_BIDDERS` from measured gas.
2. Disclose claim-window forfeiture and lack of sybil resistance to participants.
3. Use a fresh deploy key; never commit `.env` / private keys.
4. Commission an independent audit of `contracts/contracts/StackUp.sol` and CoFHE integration assumptions.

## Reporting

If you find a vulnerability in this repo, please open a private report with the maintainer rather than
filing a public issue that includes an exploit.
