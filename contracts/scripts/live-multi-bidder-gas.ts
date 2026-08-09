import * as dotenv from "dotenv";
dotenv.config();

import { ethers } from "hardhat";
import { createCofheConfig, createCofheClient } from "@cofhe/sdk/node";
import { Ethers6Adapter } from "@cofhe/sdk/adapters";
import { chains } from "@cofhe/sdk/chains";
import { Encryptable } from "@cofhe/sdk";

// Live multi-bidder gas sizing on Arbitrum Sepolia (real CoFHE, not mocks).
// Deploys a fresh short-deadline deal for each n in BIDDER_COUNTS, funds ephemeral
// bidder wallets from the deployer key, submits n bids, then measures evaluate()+finalize().
//
// Usage:
//   cd contracts && npm run bench:live-gas
//
// Requires PRIVATE_KEY with enough Sepolia ETH for: deploy + n deposits + gas.
// Deposit per bidder ≈ depositCapCredits * weiPerCredit (default 0.06 ETH).

const BIDDER_COUNTS = (process.env.BIDDER_COUNTS || "1,2,5")
  .split(",")
  .map((s) => Number(s.trim()))
  .filter((n) => n > 0);
// Per-bidder encrypt+submit on live CoFHE takes tens of seconds — size the window from n.
function biddingWindowFor(n: number) {
  return Math.max(120, 45 + n * 50);
}
const PRICE_TIERS = [8, 9, 10, 11, 12];
const MIN_QUALIFYING_QTY = 1; // any demand clears — gas measurement only
const DEPOSIT_CAP_CREDITS = 12; // minimal escrow so multi-n runs don't burn testnet ETH
const WEI_PER_CREDIT = ethers.parseEther("0.0001");
const CLAIM_WINDOW_SECONDS = 600;
// Arb Sepolia block gas limit is very large; use a conservative soft target for sizing advice.
const SAFE_TX_GAS_TARGET = 8_000_000n;

function logStep(label: string) {
  console.log(`\n=== ${label} ===`);
}

async function createClient(provider: ethers.JsonRpcProvider, signer: ethers.Wallet) {
  const cofheConfig = createCofheConfig({
    environment: "node",
    supportedChains: [chains.arbSepolia],
  });
  const client = createCofheClient(cofheConfig);
  const { publicClient, walletClient } = await Ethers6Adapter(provider, signer);
  await client.connect(publicClient, walletClient);
  return client;
}

async function runForN(
  provider: ethers.JsonRpcProvider,
  funder: ethers.Wallet,
  n: number
): Promise<{ evaluateGas: bigint; finalizeGas: bigint; address: string }> {
  const windowSeconds = biddingWindowFor(n);
  logStep(`n=${n}: deploy (bidding window ${windowSeconds}s)`);
  const StackUpFactory = await ethers.getContractFactory("StackUp", funder);
  const latestBlock = await provider.getBlock("latest");
  const deadline = (latestBlock!.timestamp as number) + windowSeconds;
  const stackup = await StackUpFactory.deploy(
    PRICE_TIERS,
    MIN_QUALIFYING_QTY,
    DEPOSIT_CAP_CREDITS,
    WEI_PER_CREDIT,
    deadline,
    n + 5,
    CLAIM_WINDOW_SECONDS
  );
  await stackup.waitForDeployment();
  const address = await stackup.getAddress();
  console.log("Deployed:", address);

  const depositWei = await stackup.depositWei();
  const bidders: ethers.Wallet[] = [];
  for (let i = 0; i < n; i++) {
    const w = ethers.Wallet.createRandom().connect(provider);
    bidders.push(w);
    const fundTx = await funder.sendTransaction({
      to: w.address,
      value: depositWei + ethers.parseEther("0.002"),
    });
    await fundTx.wait();
  }

  logStep(`n=${n}: submit ${n} sealed bid(s)`);
  for (let i = 0; i < bidders.length; i++) {
    const bidder = bidders[i];
    const now = (await provider.getBlock("latest"))!.timestamp as number;
    if (now >= deadline - 15) {
      throw new Error(`Bidding window too tight before bidder ${i + 1}/${n} — raise biddingWindowFor(${n})`);
    }
    const client = await createClient(provider, bidder);
    const [inMaxPrice, inQuantity] = await client
      .encryptInputs([Encryptable.uint32(12n), Encryptable.uint32(10n)])
      .execute();
    const bidTx = await stackup
      .connect(bidder)
      .submitBid(inMaxPrice as any, inQuantity as any, { value: depositWei });
    await bidTx.wait();
    console.log(`  bid ${i + 1}/${n} ok`);
  }

  const nowAfterBids = (await provider.getBlock("latest"))!.timestamp as number;
  const waitSec = Math.max(20, deadline - nowAfterBids + 15);
  logStep(`n=${n}: wait for deadline (${waitSec}s)`);
  await new Promise((r) => setTimeout(r, waitSec * 1000));

  logStep(`n=${n}: evaluate()`);
  const evalTx = await stackup.connect(funder).evaluate();
  const evalReceipt = await evalTx.wait();
  const evaluateGas = evalReceipt!.gasUsed;

  logStep(`n=${n}: finalize()`);
  const client = await createClient(provider, funder);
  const tierCount = Number(await stackup.tierCount());
  const tierResults: boolean[] = [];
  const signatures: string[] = [];
  for (let k = 0; k < tierCount; k++) {
    const handle = await stackup.tierClearedHandle(k);
    const result = await client.decryptForTx(handle as unknown as string).withoutPermit().execute();
    tierResults.push(result.decryptedValue !== 0n);
    signatures.push(result.signature);
  }
  const finTx = await stackup.connect(funder).finalize(tierResults, signatures);
  const finReceipt = await finTx.wait();
  const finalizeGas = finReceipt!.gasUsed;

  console.log(
    `n=${n}  evaluate=${evaluateGas}  finalize=${finalizeGas}  total=${evaluateGas + finalizeGas}`
  );
  return { evaluateGas, finalizeGas, address };
}

async function main() {
  if (!process.env.PRIVATE_KEY) {
    throw new Error("PRIVATE_KEY required in contracts/.env");
  }
  const provider = new ethers.JsonRpcProvider(
    process.env.ARBITRUM_SEPOLIA_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc"
  );
  const funder = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  console.log("Funder:", funder.address);
  console.log("Balance:", ethers.formatEther(await provider.getBalance(funder.address)), "ETH");

  const rows: Array<{ n: number; evaluateGas: bigint; finalizeGas: bigint }> = [];
  for (const n of BIDDER_COUNTS) {
    const { evaluateGas, finalizeGas } = await runForN(provider, funder, n);
    rows.push({ n, evaluateGas, finalizeGas });
  }

  logStep("Summary");
  console.log("n\tevaluate\tfinalize\ttotal\tgas/bidder");
  for (const r of rows) {
    const total = r.evaluateGas + r.finalizeGas;
    console.log(
      `${r.n}\t${r.evaluateGas}\t${r.finalizeGas}\t${total}\t${total / BigInt(r.n)}`
    );
  }

  if (rows.length >= 2) {
    const a = rows[0];
    const b = rows[rows.length - 1];
    const dN = BigInt(b.n - a.n);
    const margEval = (b.evaluateGas - a.evaluateGas) / dN;
    const margFin = (b.finalizeGas - a.finalizeGas) / dN;
    console.log(`\nMarginal gas/bidder (n=${a.n}→${b.n}): evaluate≈${margEval}  finalize≈${margFin}`);

    // Extrapolate max n under SAFE_TX_GAS_TARGET using linear model from endpoints.
    // evaluate(n) ≈ a.evaluate + margEval*(n-a.n)
    const maxByEval =
      margEval > 0n
        ? a.n + Number((SAFE_TX_GAS_TARGET - a.evaluateGas) / margEval)
        : 10_000;
    const maxByFin =
      margFin > 0n ? a.n + Number((SAFE_TX_GAS_TARGET - a.finalizeGas) / margFin) : 10_000;
    const suggested = Math.max(1, Math.min(maxByEval, maxByFin, 200));
    console.log(
      `\nSuggested maxBidders under ${SAFE_TX_GAS_TARGET} gas soft-cap (5 tiers): ≈${suggested}`
    );
    console.log("Update contracts/scripts/deploy.ts MAX_BIDDERS after reviewing these numbers.");
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
