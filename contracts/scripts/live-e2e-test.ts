import * as dotenv from "dotenv";
dotenv.config();

import { ethers } from "hardhat";
import { createCofheConfig, createCofheClient } from "@cofhe/sdk/node";
import { Ethers6Adapter } from "@cofhe/sdk/adapters";
import { chains } from "@cofhe/sdk/chains";
import { Encryptable, FheTypes } from "@cofhe/sdk";

// Deploys a short-deadline test deal on Arbitrum Sepolia and runs the FULL lifecycle against real
// CoFHE infra (not mocks): submitBid -> evaluate -> decryptForTx -> finalize -> requestSettledClaim
// -> decryptForTx -> finalizeSettledClaim -> withdrawProceeds. Single bidder, quantity large enough
// to clear every tier alone, so the whole thing is provable in one run. Prints gas used at every
// step so we get real (not mock-simulated) numbers to size maxBidders from.
//
// Confirmed working end-to-end on Arbitrum Sepolia (2026-07-28) — real threshold-network decryption,
// correct clearing tier, correct FHE.min clamping, correct claim payout. Measured gas (n=1 bidder,
// 5 tiers), dramatically lower than the mock numbers in gas-benchmark.ts, as expected (mocks compute
// everything fully on-chain; real CoFHE just writes a lightweight task record):
//   deploy=2,296,695  submitBid=351,685  evaluate()=1,065,372  finalize()=676,554
//   requestSettledClaim=208,940  finalizeSettledClaim=147,697  withdrawProceeds=48,263
// This is only an n=1 data point (no clean marginal-cost-per-bidder read yet — evaluate()/finalize()
// include per-tier fixed overhead that doesn't repeat per bidder, so real marginal cost per
// additional bidder is likely well below the n=1 total). Re-run with 2+ real bidders before raising
// maxBidders materially past its current conservative default.
//
// Multi-bidder follow-up (2026-08-09, scripts/live-multi-bidder-gas.ts, 5 tiers):
//   n=1  evaluate=1,059,299  finalize=639,168
//   n=2  evaluate=1,482,931  finalize=838,477
//   n=5  evaluate=2,755,022  finalize=1,442,143
// Marginal ≈424k / ≈201k gas per bidder (evaluate / finalize). Default maxBidders=25 stays safe
// on Arbitrum (~11.2M evaluate extrapolated).

const BIDDING_WINDOW_SECONDS = 90; // short on purpose — just for this test run
const PRICE_TIERS = [8, 9, 10, 11, 12];
const MIN_QUALIFYING_QTY = 100;
const DEPOSIT_CAP_CREDITS = 12 * 50;
const WEI_PER_CREDIT = ethers.parseEther("0.0001");
const MAX_BIDDERS = 5;
const CLAIM_WINDOW_SECONDS = 600;

function logStep(label: string) {
  console.log(`\n=== ${label} ===`);
}

async function main() {
  const provider = new ethers.JsonRpcProvider(
    process.env.ARBITRUM_SEPOLIA_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc"
  );
  const signer = new ethers.Wallet(process.env.PRIVATE_KEY!, provider);
  console.log("Using signer:", signer.address);
  console.log("Balance:", ethers.formatEther(await provider.getBalance(signer.address)), "ETH");

  logStep("Deploying short-deadline test instance");
  const StackUpFactory = await ethers.getContractFactory("StackUp", signer);
  const latestBlock = await provider.getBlock("latest");
  const deadline = (latestBlock!.timestamp as number) + BIDDING_WINDOW_SECONDS;
  const stackup = await StackUpFactory.deploy(
    PRICE_TIERS,
    MIN_QUALIFYING_QTY,
    DEPOSIT_CAP_CREDITS,
    WEI_PER_CREDIT,
    deadline,
    MAX_BIDDERS,
    CLAIM_WINDOW_SECONDS
  );
  const deployTx = stackup.deploymentTransaction();
  await stackup.waitForDeployment();
  const address = await stackup.getAddress();
  console.log("Deployed to:", address);
  console.log("Deploy gas used:", (await deployTx!.wait())!.gasUsed.toString());

  logStep("Connecting cofhe client to Arbitrum Sepolia");
  const cofheConfig = createCofheConfig({
    environment: "node",
    supportedChains: [chains.arbSepolia],
  });
  const client = createCofheClient(cofheConfig);
  const { publicClient, walletClient } = await Ethers6Adapter(provider, signer);
  await client.connect(publicClient, walletClient);

  logStep("Encrypting + submitting bid (maxPrice=12, quantity=150 — clears every tier alone)");
  const [inMaxPrice, inQuantity] = await client
    .encryptInputs([Encryptable.uint32(12n), Encryptable.uint32(150n)])
    .execute();
  const depositWei = await stackup.depositWei();
  const bidTx = await stackup.submitBid(inMaxPrice as any, inQuantity as any, { value: depositWei });
  const bidReceipt = await bidTx.wait();
  console.log("submitBid gas used:", bidReceipt!.gasUsed.toString());

  logStep(`Waiting ${BIDDING_WINDOW_SECONDS}s for bidding deadline to pass`);
  await new Promise((r) => setTimeout(r, (BIDDING_WINDOW_SECONDS + 15) * 1000));

  logStep("evaluate()");
  const evalTx = await stackup.evaluate();
  const evalReceipt = await evalTx.wait();
  console.log("evaluate() gas used:", evalReceipt!.gasUsed.toString());

  logStep("Fetching + posting tier-cleared decryptions");
  const tierCount = Number(await stackup.tierCount());
  const tierResults: boolean[] = [];
  const signatures: string[] = [];
  for (let k = 0; k < tierCount; k++) {
    const handle = await stackup.tierClearedHandle(k);
    const result = await client.decryptForTx(handle as unknown as string).withoutPermit().execute();
    console.log(`  tier ${k}: cleared=${result.decryptedValue !== 0n}`);
    tierResults.push(result.decryptedValue !== 0n);
    signatures.push(result.signature);
  }

  logStep("finalize()");
  const finTx = await stackup.finalize(tierResults, signatures);
  const finReceipt = await finTx.wait();
  console.log("finalize() gas used:", finReceipt!.gasUsed.toString());
  console.log("status:", await stackup.status(), "clearingPrice:", await stackup.clearingPrice());

  const status = Number(await stackup.status());
  if (status !== 2) {
    console.log("Deal dissolved — unexpected given quantity=150, stopping here.");
    return;
  }

  logStep("Creating self-usage permit");
  await client.permits.getOrCreateSelfPermit();

  logStep("Privately revealing owed amount (decryptForView)");
  const bid = await stackup.bids(signer.address);
  const owed = await client.decryptForView(bid.owed as unknown as string, FheTypes.Uint32).withPermit().execute();
  console.log("Owed (credits):", owed.toString());

  logStep("requestSettledClaim()");
  const reqTx = await stackup.requestSettledClaim(Number(owed));
  const reqReceipt = await reqTx.wait();
  console.log("requestSettledClaim() gas used:", reqReceipt!.gasUsed.toString());

  logStep("Fetching + posting claim-match decryption");
  const matchHandle = await stackup.pendingClaimMatchHandle(signer.address);
  const matchResult = await client.decryptForTx(matchHandle as unknown as string).withPermit().execute();
  console.log("isMatch:", matchResult.decryptedValue !== 0n);

  logStep("finalizeSettledClaim()");
  const finClaimTx = await stackup.finalizeSettledClaim(matchResult.decryptedValue !== 0n, matchResult.signature);
  const finClaimReceipt = await finClaimTx.wait();
  console.log("finalizeSettledClaim() gas used:", finClaimReceipt!.gasUsed.toString());

  logStep("withdrawProceeds()");
  const withdrawTx = await stackup.withdrawProceeds();
  const withdrawReceipt = await withdrawTx.wait();
  console.log("withdrawProceeds() gas used:", withdrawReceipt!.gasUsed.toString());

  logStep("Done");
  console.log("Final contract balance:", ethers.formatEther(await provider.getBalance(address)), "ETH");
  console.log("Final signer balance:", ethers.formatEther(await provider.getBalance(signer.address)), "ETH");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
