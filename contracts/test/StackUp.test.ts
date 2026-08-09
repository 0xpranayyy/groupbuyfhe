import { expect } from "chai";
import hre, { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { Encryptable, FheTypes } from "@cofhe/sdk";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import type { StackUp } from "../typechain-types";

const CREDITS = {
  priceTiers: [8, 9, 10, 11, 12],
  minQualifyingQty: 100,
  depositCapCredits: 12 * 50, // top tier price * a generous per-bidder quantity ceiling
};
const WEI_PER_CREDIT = ethers.parseEther("0.0001");
const MAX_BIDDERS = 1000;
const CLAIM_WINDOW_SECONDS = 7 * 24 * 60 * 60;

async function deployDeal(deadlineOffsetSeconds = 3600, maxBidders = MAX_BIDDERS) {
  const [seller, alice, bob, carol] = await ethers.getSigners();
  const StackUpFactory = await ethers.getContractFactory("StackUp");
  const latestBlock = await ethers.provider.getBlock("latest");
  const deadline = (latestBlock!.timestamp as number) + deadlineOffsetSeconds;

  const stackup = (await StackUpFactory.deploy(
    CREDITS.priceTiers,
    CREDITS.minQualifyingQty,
    CREDITS.depositCapCredits,
    WEI_PER_CREDIT,
    deadline,
    maxBidders,
    CLAIM_WINDOW_SECONDS
  )) as unknown as StackUp;
  await stackup.waitForDeployment();

  return { stackup, seller, alice, bob, carol, deadline };
}

async function submitBid(stackup: StackUp, signer: HardhatEthersSigner, maxPrice: number, quantity: number) {
  const client = await hre.cofhe.createClientWithBatteries(signer);
  const [inMaxPrice, inQuantity] = await client
    .encryptInputs([Encryptable.uint32(BigInt(maxPrice)), Encryptable.uint32(BigInt(quantity))])
    .execute();

  const depositWei = await stackup.depositWei();
  const tx = await stackup.connect(signer).submitBid(inMaxPrice as any, inQuantity as any, { value: depositWei });
  await tx.wait();
  return client;
}

async function evaluateAndFinalize(stackup: StackUp, seller: HardhatEthersSigner) {
  await stackup.connect(seller).evaluate();

  const client = await hre.cofhe.createClientWithBatteries(seller);
  const tierCount = Number(await stackup.tierCount());
  const tierResults: boolean[] = [];
  const signatures: string[] = [];
  for (let k = 0; k < tierCount; k++) {
    const handle = await stackup.tierClearedHandle(k);
    const result = await client.decryptForTx(handle as unknown as string).withoutPermit().execute();
    tierResults.push(result.decryptedValue !== 0n);
    signatures.push(result.signature);
  }

  await stackup.connect(seller).finalize(tierResults, signatures);
}

describe("StackUp", () => {
  it("clears at the highest tier that still hits the minimum, and pays out correctly", async () => {
    const { stackup, seller, alice, bob, carol, deadline } = await deployDeal();

    // Demand curve (qualifying qty at each ascending tier price):
    //   >=8: 40+40+30=110   >=9: 40+40+30=110   >=10: 40+40=80   >=11: 40   >=12: 40
    // Minimum is 100, so tier 9 (index 1) is the highest tier that still clears.
    await submitBid(stackup, alice, 12, 40);
    await submitBid(stackup, bob, 10, 40);
    await submitBid(stackup, carol, 9, 30);

    await time.increaseTo(deadline + 1);
    await evaluateAndFinalize(stackup, seller);

    expect(await stackup.status()).to.equal(2n); // Cleared
    expect(await stackup.clearingPrice()).to.equal(9);
    expect(await stackup.clearingTierIndex()).to.equal(1);

    // Alice and Bob qualify (maxPrice >= 9); Carol does not (maxPrice 9 >= 9 actually qualifies too)
    // Carol's maxPrice is exactly 9, so she qualifies as well (gte).
    const aliceOwed = 9 * 40;
    const bobOwed = 9 * 40;
    const carolOwed = 9 * 30;

    for (const [signer, owedCredits] of [
      [alice, aliceOwed],
      [bob, bobOwed],
      [carol, carolOwed],
    ] as const) {
      const before = await ethers.provider.getBalance(signer.address);

      const reqTx = await stackup.connect(signer).requestSettledClaim(owedCredits);
      const reqReceipt = await reqTx.wait();

      const client = await hre.cofhe.createClientWithBatteries(signer);
      const handle = await stackup.pendingClaimMatchHandle(signer.address);
      const result = await client.decryptForTx(handle as unknown as string).withPermit().execute();

      const finTx = await stackup
        .connect(signer)
        .finalizeSettledClaim(result.decryptedValue !== 0n, result.signature);
      const receipt = await finTx.wait();
      const gasCost = receipt!.gasUsed * receipt!.gasPrice + reqReceipt!.gasUsed * reqReceipt!.gasPrice;

      const after = await ethers.provider.getBalance(signer.address);
      const expectedRefund = (BigInt(CREDITS.depositCapCredits) - BigInt(owedCredits)) * WEI_PER_CREDIT;

      expect(after - before + gasCost).to.equal(expectedRefund);
    }

    await stackup.connect(seller).withdrawProceeds();
    const totalProceedsWei = (BigInt(aliceOwed) + BigInt(bobOwed) + BigInt(carolOwed)) * WEI_PER_CREDIT;
    expect(await ethers.provider.getBalance(await stackup.getAddress())).to.equal(0n);
    void totalProceedsWei;
  });

  it("dissolves and fully refunds everyone when the group never hits the minimum", async () => {
    const { stackup, seller, alice, bob, deadline } = await deployDeal();

    // Nobody's maxPrice ever clears >=100 units at any tier.
    await submitBid(stackup, alice, 12, 20);
    await submitBid(stackup, bob, 8, 20);

    await time.increaseTo(deadline + 1);
    await evaluateAndFinalize(stackup, seller);

    expect(await stackup.status()).to.equal(3n); // Dissolved

    const depositWei = await stackup.depositWei();
    for (const signer of [alice, bob]) {
      const before = await ethers.provider.getBalance(signer.address);
      const tx = await stackup.connect(signer).claimDissolvedRefund();
      const receipt = await tx.wait();
      const gasCost = receipt!.gasUsed * receipt!.gasPrice;
      const after = await ethers.provider.getBalance(signer.address);
      expect(after - before + gasCost).to.equal(depositWei);
    }
  });

  it("rejects a settled claim for the wrong amount", async () => {
    const { stackup, seller, alice, bob, carol, deadline } = await deployDeal();

    await submitBid(stackup, alice, 12, 40);
    await submitBid(stackup, bob, 10, 40);
    await submitBid(stackup, carol, 9, 30);

    await time.increaseTo(deadline + 1);
    await evaluateAndFinalize(stackup, seller);

    await stackup.connect(alice).requestSettledClaim(500); // wrong amount, real owed is 360
    const client = await hre.cofhe.createClientWithBatteries(alice);
    const handle = await stackup.pendingClaimMatchHandle(alice.address);
    const result = await client.decryptForTx(handle as unknown as string).withPermit().execute();

    await expect(
      stackup.connect(alice).finalizeSettledClaim(result.decryptedValue !== 0n, result.signature)
    ).to.be.revertedWith("claimed amount incorrect");
  });

  it("lets anyone trigger evaluation once the deadline passes, not just the seller", async () => {
    const { stackup, alice, bob, deadline } = await deployDeal();

    await submitBid(stackup, alice, 12, 40);
    await submitBid(stackup, bob, 8, 20);

    await time.increaseTo(deadline + 1);
    // Bob (a bidder, not the seller) triggers evaluation — this must not revert.
    await expect(stackup.connect(bob).evaluate()).to.not.be.reverted;
    expect(await stackup.status()).to.equal(1n); // Evaluating
  });

  it("enforces the bidder cap so evaluate()/finalize() can't grow past a safe gas bound", async () => {
    const { stackup, alice, bob, carol } = await deployDeal(3600, 2);

    await submitBid(stackup, alice, 12, 40);
    await submitBid(stackup, bob, 10, 40);

    const client = await hre.cofhe.createClientWithBatteries(carol);
    const [inMaxPrice, inQuantity] = await client
      .encryptInputs([Encryptable.uint32(9n), Encryptable.uint32(30n)])
      .execute();
    const depositWei = await stackup.depositWei();

    await expect(
      stackup.connect(carol).submitBid(inMaxPrice as any, inQuantity as any, { value: depositWei })
    ).to.be.revertedWith("bidder cap reached");
  });

  it("lets the seller force-withdraw after the claim window even with an unclaimed bidder", async () => {
    const shortClaimWindow = 60;
    const [seller, alice, bob, carol] = await ethers.getSigners();
    const StackUpFactory = await ethers.getContractFactory("StackUp");
    const latestBlock = await ethers.provider.getBlock("latest");
    const deadline = (latestBlock!.timestamp as number) + 3600;
    const stackup = (await StackUpFactory.deploy(
      CREDITS.priceTiers,
      CREDITS.minQualifyingQty,
      CREDITS.depositCapCredits,
      WEI_PER_CREDIT,
      deadline,
      MAX_BIDDERS,
      shortClaimWindow
    )) as unknown as StackUp;
    await stackup.waitForDeployment();

    // Same demand curve as the "clears" test above: >=9 hits the 100-unit minimum (110).
    await submitBid(stackup, alice, 12, 40);
    await submitBid(stackup, bob, 10, 40);
    await submitBid(stackup, carol, 9, 30);

    await time.increaseTo(deadline + 1);
    await evaluateAndFinalize(stackup, seller);
    expect(await stackup.status()).to.equal(2n); // Cleared

    // Neither alice nor bob claims. Before the claim window closes, the seller can't withdraw.
    await expect(stackup.connect(seller).withdrawProceeds()).to.be.revertedWith("pending claims");

    await time.increase(shortClaimWindow + 1);

    // After the window, the seller can sweep the full balance despite the unclaimed bids.
    const contractBalance = await ethers.provider.getBalance(await stackup.getAddress());
    await expect(stackup.connect(seller).withdrawProceeds()).to.not.be.reverted;
    expect(await ethers.provider.getBalance(await stackup.getAddress())).to.equal(0n);
    expect(contractBalance).to.be.gt(0n);

    // Bidders can no longer start a settled claim after the window — the forfeiture is hard.
    await expect(stackup.connect(alice).requestSettledClaim(360)).to.be.revertedWith("claim window closed");
  });

  it("rejects minQualifyingQty of zero", async () => {
    const StackUpFactory = await ethers.getContractFactory("StackUp");
    const latestBlock = await ethers.provider.getBlock("latest");
    const deadline = (latestBlock!.timestamp as number) + 3600;
    await expect(
      StackUpFactory.deploy(
        CREDITS.priceTiers,
        0,
        CREDITS.depositCapCredits,
        WEI_PER_CREDIT,
        deadline,
        MAX_BIDDERS,
        CLAIM_WINDOW_SECONDS
      )
    ).to.be.revertedWith("minQualifyingQty=0");
  });

  it("clamps quantity so a bidder can't overflow the euint32 cost multiplication", async () => {
    const { stackup, alice } = await deployDeal();

    const client = await hre.cofhe.createClientWithBatteries(alice);
    const [inMaxPrice, inQuantity] = await client
      .encryptInputs([Encryptable.uint32(12n), Encryptable.uint32(BigInt(2 ** 32 - 1))])
      .execute();
    const depositWei = await stackup.depositWei();
    await (
      await stackup.connect(alice).submitBid(inMaxPrice as any, inQuantity as any, { value: depositWei })
    ).wait();

    const maxQuantityPerBidder = await stackup.maxQuantityPerBidder();
    const bid = await stackup.bids(alice.address);
    await hre.cofhe.mocks.expectPlaintext(bid.quantity as any, BigInt(maxQuantityPerBidder));
  });

  it("rejects more price tiers than the frontend can render", async () => {
    const StackUpFactory = await ethers.getContractFactory("StackUp");
    const latestBlock = await ethers.provider.getBlock("latest");
    const deadline = (latestBlock!.timestamp as number) + 3600;
    const nineTiers = [1, 2, 3, 4, 5, 6, 7, 8, 9];

    await expect(
      StackUpFactory.deploy(
        nineTiers,
        CREDITS.minQualifyingQty,
        nineTiers[nineTiers.length - 1] * 50,
        WEI_PER_CREDIT,
        deadline,
        MAX_BIDDERS,
        CLAIM_WINDOW_SECONDS
      )
    ).to.be.revertedWith("too many tiers");
  });
});
