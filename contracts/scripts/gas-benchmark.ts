import hre, { ethers } from "hardhat";
import { Encryptable } from "@cofhe/sdk";

// Measures gas cost of evaluate()/finalize() (5 tiers) at increasing bidder counts, against the
// CoFHE hardhat mocks.
//
// IMPORTANT CAVEAT, confirmed empirically: mock gas numbers are NOT a reliable stand-in for real
// CoFHE gas costs. Mocks execute every FHE op fully on-chain in Solidity (plaintext arithmetic +
// ACL bookkeeping + event logging); real CoFHE only writes a lightweight task record on-chain and
// does the actual computation off-chain via the coprocessor. Measured mock cost here is ~2.0M gas
// per additional bidder in evaluate() and ~0.6M gas per additional bidder in finalize() (5 tiers) —
// at that rate, just 8 bidders already blows through Hardhat's ~16.7M per-tx gas cap. Real on-chain
// cost per FHE op should be far lower (dominated by a fixed per-call overhead, not full computation),
// so real capacity is very likely much higher than this suggests. Treat these numbers as a smoke
// test / regression signal only. Before raising maxBidders for a real deployment, run this same
// benchmark shape against a live Arbitrum Sepolia deploy and size the cap from those numbers.
//
// Last measured (mocks, 5 tiers, logMocks disabled):
//   n=2  evaluate=5,967,793 gas   finalize=1,919,797 gas   total=7,887,590 gas
//   n=5  evaluate=12,070,965 gas  finalize=3,790,467 gas   total=15,861,432 gas
//   n=8  evaluate() alone exceeds Hardhat's 16,777,216 per-tx gas cap
const BIDDER_COUNTS = [2, 5];
const PRICE_TIERS = [8, 9, 10, 11, 12];

async function deployDeal(maxBidders: number) {
  const StackUpFactory = await ethers.getContractFactory("StackUp");
  const latestBlock = await ethers.provider.getBlock("latest");
  const deadline = (latestBlock!.timestamp as number) + 3600;
  const stackup = await StackUpFactory.deploy(
    PRICE_TIERS,
    1, // minQualifyingQty=1 so any nonzero demand clears — irrelevant to gas, keeps it simple
    12 * 50,
    ethers.parseEther("0.0001"),
    deadline,
    maxBidders,
    7 * 24 * 60 * 60
  );
  await stackup.waitForDeployment();
  return { stackup, deadline };
}

async function main() {
  await hre.cofhe.mocks.deployMocks();
  const allSigners = await ethers.getSigners();
  const funder = allSigners[0];

  for (const n of BIDDER_COUNTS) {
    if (n + 1 > allSigners.length) {
      throw new Error(`Need ${n + 1} accounts, only ${allSigners.length} available — raise hardhat.accounts.count`);
    }
    const { stackup, deadline } = await deployDeal(n + 5);
    const depositWei = await stackup.depositWei();

    const wallets = allSigners.slice(1, n + 1);

    for (const wallet of wallets) {
      const client = await hre.cofhe.createClientWithBatteries(wallet);
      const [inMaxPrice, inQuantity] = await client
        .encryptInputs([Encryptable.uint32(12n), Encryptable.uint32(10n)])
        .execute();
      const tx = await stackup
        .connect(wallet)
        .submitBid(inMaxPrice as any, inQuantity as any, { value: depositWei });
      await tx.wait();
    }

    await ethers.provider.send("evm_increaseTime", [3601]);
    await ethers.provider.send("evm_mine", []);

    const evalTx = await stackup.evaluate({ gasLimit: 16_000_000n });
    const evalReceipt = await evalTx.wait();

    const client = await hre.cofhe.createClientWithBatteries(funder);
    const tierCount = Number(await stackup.tierCount());
    const tierResults: boolean[] = [];
    const signatures: string[] = [];
    for (let k = 0; k < tierCount; k++) {
      const handle = await stackup.tierClearedHandle(k);
      const result = await client.decryptForTx(handle as unknown as string).withoutPermit().execute();
      tierResults.push(result.decryptedValue !== 0n);
      signatures.push(result.signature);
    }

    const finTx = await stackup.finalize(tierResults, signatures, { gasLimit: 16_000_000n });
    const finReceipt = await finTx.wait();

    console.log(
      `n=${n.toString().padStart(3)}  evaluate()=${evalReceipt!.gasUsed.toString().padStart(9)} gas` +
        `  finalize()=${finReceipt!.gasUsed.toString().padStart(9)} gas` +
        `  total=${(evalReceipt!.gasUsed + finReceipt!.gasUsed).toString().padStart(9)} gas` +
        `  (${((evalReceipt!.gasUsed + finReceipt!.gasUsed) / BigInt(n)).toString()} gas/bidder)`
    );
    void deadline;
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
