// Decode a CKB address into its lock script, so a member can withdraw to any
// wallet (an exchange deposit address, JoyID, Neuron). Supports the full
// format (bech32m, RFC 0021) and the old short format for the default
// secp256k1 lock, which some exchanges still hand out.

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32M = 0x2bc830a3;
const SECP256K1_BLAKE160 = "0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8";
const MULTISIG = "0x5c5069eb0857efc65e1bca0c07df34c31663b3622fd3876c876320fc9634e2a8";
const ANYONE_CAN_PAY_MAINNET = "0xd369597ff47f29fbc0d47d2e3775370d1250b85140c670e4718af712983a2354";
const ANYONE_CAN_PAY_TESTNET = "0x3419a1c09eb2567f6552ee7a8ecffd64155cffe0f1796e6e61ec088d740c1356";

export type LockScript = { code_hash: `0x${string}`; hash_type: "type" | "data" | "data1" | "data2"; args: `0x${string}` };

function polymod(values: number[]) {
  const gen = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= gen[i]!;
  }
  return chk >>> 0;
}

function hrpExpand(hrp: string) {
  return [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31)];
}

function convertBits(data: number[], from: number, to: number) {
  let acc = 0;
  let bits = 0;
  const out: number[] = [];
  const max = (1 << to) - 1;
  for (const v of data) {
    acc = (acc << from) | v;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >> bits) & max);
    }
  }
  return out;
}

const hex = (b: number[]) => `0x${b.map((x) => x.toString(16).padStart(2, "0")).join("")}` as `0x${string}`;

/** Lock script of a CKB address, or an error that says what is wrong with it. */
export function addressToScript(address: string, chain: "testnet" | "mainnet"): LockScript {
  const a = address.trim().toLowerCase();
  const sep = a.lastIndexOf("1");
  const hrp = a.slice(0, sep);
  const want = chain === "mainnet" ? "ckb" : "ckt";
  if (hrp !== want) throw new Error(chain === "mainnet" ? "This is not a CKB mainnet address (it should start with ckb1)." : "This is not a CKB testnet address (it should start with ckt1).");
  const data = [...a.slice(sep + 1)].map((c) => CHARSET.indexOf(c));
  if (data.some((d) => d < 0) || data.length < 7) throw new Error("The address has characters that are not allowed.");
  const check = polymod([...hrpExpand(hrp), ...data]);
  const payload = convertBits(data.slice(0, -6), 5, 8);
  const format = payload[0];
  if (format === 0x00) {
    if (check !== BECH32M) throw new Error("The address checksum is wrong. Check for a typo.");
    const codeHash = payload.slice(1, 33);
    const hashType = payload[33];
    const types: Record<number, LockScript["hash_type"]> = { 0: "data", 1: "type", 2: "data1", 4: "data2" };
    if (!(hashType! in types)) throw new Error("Unknown hash type in the address.");
    return { code_hash: hex(codeHash), hash_type: types[hashType!]!, args: hex(payload.slice(34)) };
  }
  if (format === 0x01) {
    if (check !== 1) throw new Error("The address checksum is wrong. Check for a typo.");
    const index = payload[1];
    const args = hex(payload.slice(2, 22));
    const code = index === 0 ? SECP256K1_BLAKE160 : index === 1 ? MULTISIG : index === 2 ? (chain === "mainnet" ? ANYONE_CAN_PAY_MAINNET : ANYONE_CAN_PAY_TESTNET) : null;
    if (!code) throw new Error("Unknown short address type.");
    return { code_hash: code as `0x${string}`, hash_type: "type", args };
  }
  throw new Error("This address format is not supported. Use the full ckb1q... address.");
}
