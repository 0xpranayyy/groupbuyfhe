# StackUp

A sealed-bid group buy built on [Fhenix CoFHE](https://cofhe-docs.fhenix.zone/). Everyone submits an
**encrypted** max price and quantity. The contract sums qualifying demand at each price tier —
homomorphically, without ever decrypting a single bid — and checks whether the group hit the seller's
minimum. If some tier does, the deal **clears** there and everyone settles at that one uniform price. If
nothing clears, the deal **dissolves**: every deposit is fully refunded and nothing about anyone's bid is
ever revealed.

## How it works

- A seller posts a discrete price ladder (e.g. 8/9/10/11/12 credits) and a minimum qualifying quantity.
- Every bidder encrypts `(maxPrice, quantity)` client-side and submits it with a fixed, identical deposit —
  so the deposit amount itself reveals nothing about the real bid.
- After the bidding deadline, the contract computes, per tier, `Σ select(maxPrice ≥ tierPrice, quantity, 0)`
  over all bidders — entirely on ciphertexts — and marks whether each tier's total clears the minimum.
- The seller reveals only those tier pass/fail flags on-chain (via CoFHE's `decryptForTx`). The **individual
  bids and the raw aggregate quantity are never decrypted, ever** — only "did tier K clear?" for each tier.
- The deal settles at the *highest* tier that cleared (maximize price subject to still clearing). Each
  bidder can then privately unseal (`decryptForView`, client-side only) what they personally owe, and claim
  their refund — the only number that becomes known to anyone besides the bidder is their own, and only
  once they choose to claim.

See `contracts/contracts/StackUp.sol` for the full mechanism design and rationale.

## Live deployment

- Contract: [`0x418bfFdEFa287bd8Bab81C43109454e7C7596AA3`](https://sepolia.arbiscan.io/address/0x418bfFdEFa287bd8Bab81C43109454e7C7596AA3)
  on Arbitrum Sepolia — 5 tiers (8–12 credits), 100-unit minimum, 25-bidder cap, 14-day claim window.
- The full lifecycle (encrypted bid → homomorphic tally → real threshold-network decryption → clearing →
  private claim reveal → payout) has been run end-to-end against this deployment's CoFHE infrastructure,
  not just local mocks — see `contracts/scripts/live-e2e-test.ts` for the script and its header comment for
  the measured real gas numbers.

## Project layout

```
contracts/   Hardhat + Solidity (FHE.sol from @fhenixprotocol/cofhe-contracts)
frontend/    Vite + React + TS, wagmi/viem for chain I/O, @cofhe/sdk + @cofhe/react for FHE
```

## Prerequisites

- Node.js 20+ (this repo was set up with nvm; see below if you don't have Node installed)
- An injected browser wallet (MetaMask or similar) for the frontend

If you don't have Node.js/npm, install [nvm](https://github.com/nvm-sh/nvm) and then:

```bash
nvm install --lts
```

## 1. Contracts — install, compile, test

```bash
cd contracts
npm install
npm run compile
npm test
```

`npm test` runs the full deal lifecycle — clearing, dissolving, and a rejected bad claim — against
`@cofhe/hardhat-plugin`'s on-chain mocks (no real CoFHE network needed, no wallet needed). This is the
fastest way to verify the mechanism after any contract change.

### Trying it against a local Hardhat node (no testnet ETH needed)

```bash
npm run node                    # in one terminal — starts a local chain with CoFHE mocks auto-deployed
npm run deploy:localhost        # in another — deploys the demo deal, prints its address
```

### Deploying to Arbitrum Sepolia

```bash
cp .env.example .env
# edit .env: set PRIVATE_KEY to a funded Arbitrum Sepolia testnet key, and optionally ARBITRUM_SEPOLIA_RPC_URL
npm run deploy:arbitrum-sepolia
```

This deploys the demo deal configured in `scripts/deploy.ts` (5 tiers, 100-unit minimum, 7-day bidding
window, 25-bidder cap, 14-day claim window — edit the constants at the top of that file for your own deal).
**Never commit `.env` or a real private key.** Deployment is your call to make — nothing in this repo
deploys or spends funds on its own.

### Sizing `maxBidders`

`evaluate()`/`finalize()` cost `O(tiers × bidders)` FHE operations in a single transaction — past some
bidder count that exceeds the block gas limit and permanently bricks the deal (nobody can ever call
`evaluate()`/`finalize()` again, and every deposit is stuck). `submitBid()` enforces a hard `maxBidders`
cap for exactly this reason.

```bash
npm run bench:gas          # mock smoke test only — not for capacity decisions
npm run bench:live-gas     # real CoFHE on Arbitrum Sepolia; sizes maxBidders
```

`bench:live-gas` deploys short-lived deals at n=1,2,5 bidders (override with `BIDDER_COUNTS=1,2,5,10`),
prints evaluate/finalize gas, and suggests a `maxBidders` under an 8M-gas soft target. Live measured
(Arbitrum Sepolia, 2026-08-09, 5 tiers): n=1 → 1.06M/0.64M, n=2 → 1.48M/0.84M, n=5 → 2.76M/1.44M
(evaluate/finalize). That supports the default `maxBidders=25` on Arbitrum (~11M evaluate at n=25).
Mock numbers from `bench:gas` remain useful as a regression signal only.

## 2. Frontend

```bash
cd frontend
npm install --legacy-peer-deps
cp .env.example .env.local
# edit .env.local: set VITE_STACKUP_ADDRESS to the deployed address, VITE_CHAIN_ID
# (421614 for Arbitrum Sepolia, 31337 for a local Hardhat node), and VITE_PRIVY_APP_ID
# (see "Wallet connection" below) — restart `npm run dev` after editing
npm run dev
```

`--legacy-peer-deps` is needed once, at install time: Privy's wagmi bindings peer-require a newer viem
than an unrelated optional Privy peer (`permissionless`, for ERC-4337 smart accounts we don't use)
resolves to — a conflict between two Privy-internal peers, not something in this app's own code.

The chain ID is explicit (not inferred from wallet/connector order) so the app always reads the right
network regardless of what's connected. Open the printed local URL:

- **`/`** is the marketing landing page — mechanism explainer, privacy guarantees, FAQ — with a "Launch app"
  CTA into the dashboard.
- **`/app`** is the actual dashboard. Connect a wallet there, and:
  - **Bidders** see the price ladder, a live countdown, and a bid form while the deal is open.
  - **The seller** (the address that deployed the contract) sees extra controls to close bidding, reveal the
    clearing outcome, and withdraw proceeds once everyone has claimed.
  - After clearing (or dissolving), each bidder sees a claim panel to privately reveal and collect their
    outcome.

### Wallet connection

Wallet connect/disconnect is handled by [Privy](https://privy.io) (`@privy-io/react-auth` +
`@privy-io/wagmi`), not a hand-rolled `injected()` connector — gets MetaMask/Coinbase/Rainbow, WalletConnect
(QR-code fallback for any wallet without a detected extension), and email-login embedded wallets out of the
box, all through wagmi's normal hooks (`useAccount`, `usePublicClient`, etc. work unchanged elsewhere in
the app).

Requires a **Privy App ID** in `VITE_PRIVY_APP_ID` — get one free at
[dashboard.privy.io](https://dashboard.privy.io) (create an app, copy the App ID from its settings). The
App ID is a public, client-side identifier, safe to commit to `.env.local`/ship in the built JS. **Privy
also issues an App Secret — never put that anywhere in this repo or in frontend code.** It's a server-side
credential for Privy's management API; this app has no backend, so it has no use for it at all. If an App
Secret is ever pasted somewhere it could leak (chat, a public repo, client-side code), treat it as
compromised and regenerate it from the Privy dashboard.

Login methods, embedded-wallet behavior, and supported chains are configured in
`frontend/src/lib/privy.ts`.

### Brand

Colors, type, and spacing are pulled directly from fhenix.io's own CSS (navy `#001623`, cyan `#0ad9dc`,
sharp 0px corners) — see `frontend/src/index.css`. Headings use Clash Grotesk (Fontshare), body/UI text
uses Geist Sans, and addresses/numeric values use Geist Mono (both self-hosted via `@fontsource`).

## Notes and known limitations (v1 scope)

This is a **testnet-ready** sealed-bid demo. Do not point mainnet / real funds at it without an
independent audit, live multi-bidder gas sizing, and a decision that the claim-window forfeiture
tradeoff is acceptable for your users.

- After changing `StackUp.sol`, run `npm run compile && npm run sync:abi` in `contracts/` to refresh
  `frontend/src/lib/StackUpAbi.json`.
- The frontend only supports up to 8 price tiers (`useDeal.ts` reads tiers via a fixed set of hooks, since
  React hooks can't be called a dynamic number of times) — raise that if you need more tiers.
- Single hardcoded deal per contract deployment — not a multi-deal marketplace.
- `evaluate()`/`finalize()` cost `O(tiers × bidders)` FHE operations, bounded by the deploy-time
  `maxBidders` cap (see "Sizing `maxBidders`" above) so it can't exceed the block gas limit and brick the
  deal. `evaluate()` is permissionless — anyone can trigger it once the deadline passes, so an absent
  seller can't strand bidder funds by not showing up.
- `withdrawProceeds()` lets the seller sweep once everyone's claimed, or once the `claimWindow` passes,
  whichever comes first — so one bidder who never claims can't block the seller forever. The tradeoff:
  claim before the window closes, or forfeit that refund to the seller. There's no equivalent timeout on
  the *dissolved* path (`claimDissolvedRefund`) since an unclaimed refund there doesn't block anyone else.
- No third-party audit. It has passed a careful self-review (see below) and a full live run on Arbitrum
  Sepolia, but that's not a substitute for independent review — don't point real funds at it without one.
- No sybil resistance. Nothing stops one entity from bidding through several addresses to influence
  whether/where a deal clears — same limitation every pseudonymous on-chain mechanism without an identity
  layer has. Not something this contract can fix on its own.
- All monetary values are tracked in an abstract "credits" unit (`priceTiers`, `depositCapCredits`, bid
  `quantity`) scaled to real ETH via a fixed `weiPerCredit` set at deploy time. `quantity` is clamped to
  `maxQuantityPerBidder` at submission time (derived from the top tier price and `maxBidders`) so FHE
  arithmetic — which wraps on overflow, it does not revert like native Solidity math — can never wrap
  around in `evaluate()`'s tier-total sum or `finalize()`'s cost multiplication.

### Self-review findings

A deliberate adversarial re-read of `StackUp.sol` (not a substitute for a real audit) turned up and fixed
two real issues before the changes above:

- **Unbounded `quantity` allowed an overflow exploit.** Nothing capped a bidder's encrypted quantity, and
  it fed directly into `evaluate()`'s per-tier sum and `finalize()`'s `clearingPrice × quantity` cost
  calculation — both `euint32` multiplication/addition, which wrap on overflow rather than reverting. A
  bidder could have picked a quantity engineered to wrap their own `cost` down to near-zero while still
  counting (possibly inflated) toward tier demand, letting them manipulate whether/where a deal clears
  while claiming back nearly their full deposit. Fixed by clamping quantity to a safe per-bidder ceiling
  at submission time, proven in `test/StackUp.test.ts`.
- **No cap on `priceTiers.length`.** The frontend only ever renders 8 tiers; a seller could otherwise
  deploy with more and silently break rendering for anything past the 8th (and, before the fix above
  existed, `tierCount = uint8(n)` would have silently truncated for `n > 255`). Fixed with a constructor
  cap matching the frontend's limit.
