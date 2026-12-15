// Testnet faucet for new browser wallets.
//
// A Fiber node that accepts a channel must put in its own reserve (about 99
// CKB on chain). A brand new browser wallet has nothing on chain, so before the
// hub opens a channel to it, this faucet sends it a little test CKB.
//
// The faucet key is made on the server the first time it is needed and stays
// in DATA_DIR. It only ever holds testnet coins. Fill it by sending testnet CKB
// to the address GET /testnet/faucet shows.

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ccc } from "@ckb-ccc/core";

export type LockScript = { code_hash: string; hash_type: string; args: string };

export class Faucet {
  private signer: ccc.SignerCkbPrivateKey;
  readonly client: ccc.Client;

  constructor(dataDir: string) {
    const file = join(dataDir, "faucet.key");
    if (!existsSync(file)) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, "0x" + randomBytes(32).toString("hex"), { mode: 0o600 });
    }
    this.client = new ccc.ClientPublicTestnet();
    this.signer = new ccc.SignerCkbPrivateKey(this.client, readFileSync(file, "utf8").trim());
  }

  async address() {
    return (await this.signer.getRecommendedAddressObj()).toString();
  }

  async balance() {
    const a = await this.signer.getRecommendedAddressObj();
    return await this.client.getBalance([a.script]);
  }

  /** Send `ckb` CKB to a secp256k1 lock. Returns the transaction hash. */
  async send(lock: LockScript, ckb: number): Promise<string> {
    const tx = ccc.Transaction.from({
      outputs: [{ lock: { codeHash: lock.code_hash, hashType: lock.hash_type as ccc.HashTypeLike, args: lock.args }, capacity: ccc.fixedPointFrom(ckb) }],
    });
    await tx.completeInputsByCapacity(this.signer);
    await tx.completeFeeBy(this.signer, 1000);
    return await this.signer.sendTransaction(tx);
  }

  async committed(hash: string) {
    const r = await this.client.getTransaction(hash).catch(() => undefined);
    return r?.status === "committed";
  }
}
