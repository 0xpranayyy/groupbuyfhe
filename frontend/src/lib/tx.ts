import type { PublicClient } from "viem";

/**
 * writeContractAsync resolves once the wallet broadcasts a transaction, not once it's mined —
 * and it never checks whether execution actually succeeded. Every write in this app either has a
 * dependent on-chain read right after it, or a success message the user should be able to trust,
 * so every write needs to wait for (and check) its receipt before being treated as done.
 */
export async function waitForTx(publicClient: PublicClient, hash: `0x${string}`) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new Error("Transaction reverted on-chain.");
  }
  return receipt;
}
