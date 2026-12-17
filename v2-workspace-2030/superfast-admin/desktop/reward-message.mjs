const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export const rewardClaimFormat = "superfast.validator-reward-withdrawal.v1";
export function rewardAmount(value) {
  if (
    typeof value !== "string" ||
    !/^[1-9][0-9]{0,19}$/.test(value) ||
    BigInt(value) > 18446744073709551615n
  )
    throw new Error("领取金额必须是精确的正整数 lamports");
  return BigInt(value);
}
export function publicKeyBytes(value) {
  if (typeof value !== "string" || value.length < 32 || value.length > 44)
    throw new Error("公钥或区块哈希无效");
  let number = 0n;
  for (const char of value) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error("公钥或区块哈希无效");
    number = number * 58n + BigInt(index);
  }
  let hex = number.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const body = number === 0n ? Buffer.alloc(0) : Buffer.from(hex, "hex");
  const zeros = value.match(/^1*/)[0].length;
  const result = Buffer.concat([Buffer.alloc(zeros), body]);
  if (result.length !== 32 || result.every((byte) => byte === 0))
    throw new Error("公钥或区块哈希无效");
  return result;
}

// This constructs exactly one native stake reward withdrawal. No arbitrary
// message, destination, program, instruction or additional signer is accepted.
export function validatorRewardMessage(request) {
  if (
    !request ||
    Object.keys(request).sort().join() !==
      [
        "format",
        "stakerAddress",
        "validatorAddress",
        "recentBlockhash",
        "amountLamports",
      ]
        .sort()
        .join() ||
    request.format !== rewardClaimFormat ||
    request.stakerAddress === request.validatorAddress
  )
    throw new Error("奖励领取签名请求无效");
  const owner = publicKeyBytes(request.stakerAddress),
    validator = publicKeyBytes(request.validatorAddress),
    recent = publicKeyBytes(request.recentBlockhash);
  const program = publicKeyBytes("Stake11111111111111111111111111111111111111");
  const instruction = Buffer.alloc(62);
  instruction.writeUInt32LE(11, 0);
  instruction.writeBigUInt64LE(rewardAmount(request.amountLamports), 42);
  return Buffer.concat([
    Buffer.from([1, 0, 1, 3]),
    owner,
    validator,
    program,
    recent,
    Buffer.from([1, 2, 2, 0, 1, 62]),
    instruction,
  ]);
}
