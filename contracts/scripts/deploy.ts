import { ethers } from "hardhat";

// Demo deal: 5 price tiers (credits), 100-unit minimum, uniform per-bidder deposit cap,
// 1 credit = 0.0001 ETH, 7-day bidding window. Adjust freely before deploying your own deal.
const PRICE_TIERS = [8, 9, 10, 11, 12];
const MIN_QUALIFYING_QTY = 100;
const DEPOSIT_CAP_CREDITS = 12 * 50;
const WEI_PER_CREDIT = ethers.parseEther("0.0001");
const BIDDING_WINDOW_SECONDS = 7 * 24 * 60 * 60;
// Sized from live CoFHE gas on Arbitrum Sepolia (2026-08-09), 5 tiers:
//   n=1  evaluate=1,059,299  finalize=639,168
//   n=2  evaluate=1,482,931  finalize=838,477
//   n=5  evaluate=2,755,022  finalize=1,442,143
// Marginal ≈ 424k evaluate / 201k finalize per extra bidder.
// Extrapolated n=25: evaluate≈11.2M, finalize≈5.5M — under Arbitrum's ~32M block gas limit
// with headroom. Re-run `BIDDER_COUNTS=1,2,5,10 npm run bench:live-gas` before raising further.
const MAX_BIDDERS = 25;
// How long bidders have to claim after the deal clears before the seller can force-withdraw the
// remainder (forfeiting any refund a bidder never claimed in time).
const CLAIM_WINDOW_SECONDS = 14 * 24 * 60 * 60;

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying StackUp with:", deployer.address);

  const latestBlock = await ethers.provider.getBlock("latest");
  const deadline = (latestBlock!.timestamp as number) + BIDDING_WINDOW_SECONDS;

  const StackUpFactory = await ethers.getContractFactory("StackUp");
  const stackup = await StackUpFactory.deploy(
    PRICE_TIERS,
    MIN_QUALIFYING_QTY,
    DEPOSIT_CAP_CREDITS,
    WEI_PER_CREDIT,
    deadline,
    MAX_BIDDERS,
    CLAIM_WINDOW_SECONDS
  );
  await stackup.waitForDeployment();

  console.log("StackUp deployed to:", await stackup.getAddress());
  console.log("Price tiers (credits):", PRICE_TIERS);
  console.log("Minimum qualifying quantity:", MIN_QUALIFYING_QTY);
  console.log("Deposit per bidder (wei):", await stackup.depositWei());
  console.log("Bidding deadline (unix):", deadline);
  console.log("Max bidders:", MAX_BIDDERS);
  console.log("Claim window (seconds):", CLAIM_WINDOW_SECONDS);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
