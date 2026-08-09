#!/usr/bin/env node
/**
 * Copies the compiled StackUp ABI into the frontend.
 * Run from contracts/: npm run sync:abi
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const artifactPath = path.join(
  __dirname,
  "..",
  "artifacts",
  "contracts",
  "StackUp.sol",
  "StackUp.json"
);
const outPath = path.join(__dirname, "..", "..", "frontend", "src", "lib", "StackUpAbi.json");

if (!fs.existsSync(artifactPath)) {
  console.error("Missing artifact. Run `npm run compile` in contracts/ first.");
  process.exit(1);
}

const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
if (!Array.isArray(artifact.abi)) {
  console.error("Artifact has no abi array.");
  process.exit(1);
}

fs.writeFileSync(outPath, JSON.stringify(artifact.abi, null, 2) + "\n");
console.log(`Synced ABI (${artifact.abi.length} entries) → frontend/src/lib/StackUpAbi.json`);
