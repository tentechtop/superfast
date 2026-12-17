/** Internal exact arithmetic on owned little-endian base-256 digits. */

export type WideAccountAmount = readonly number[];
export const maximumAccountU64 = '18446744073709551615';
const digits = '0123456789abcdef';

function trim(bytes: number[]): number[] {
  while (bytes.length > 1 && bytes[bytes.length - 1] === 0) bytes.pop();
  return bytes;
}

export function amountFromLEHex(hex: string): WideAccountAmount {
  const out: number[] = [];
  for (let index = 0; index < hex.length; index += 2) {
    out.push(digits.indexOf(hex[index]!) * 16 + digits.indexOf(hex[index + 1]!));
  }
  return trim(out);
}

export function accountBytesHex(bytes: Uint8Array): string {
  let out = '';
  for (let index = 0; index < bytes.length; index++) {
    const byte = bytes[index]!;
    out += digits[byte >>> 4]! + digits[byte & 15]!;
  }
  return out;
}

export function amountToLE256Hex(amount: WideAccountAmount): string {
  if (!amountFitsLE256(amount)) throw new Error('INTERNAL_AMOUNT');
  let out = '';
  for (let index = 0; index < 32; index++) {
    const byte = amount[index] ?? 0;
    out += digits[byte >>> 4]! + digits[byte & 15]!;
  }
  return out;
}

export function amountFitsLE256(amount: WideAccountAmount): boolean {
  return amount.length <= 32;
}

export function amountIsZero(amount: WideAccountAmount): boolean {
  return amount.length === 1 && amount[0] === 0;
}

export function compareAmounts(left: WideAccountAmount, right: WideAccountAmount): number {
  if (left.length !== right.length) return left.length < right.length ? -1 : 1;
  for (let index = left.length - 1; index >= 0; index--) {
    if (left[index] !== right[index]) return left[index]! < right[index]! ? -1 : 1;
  }
  return 0;
}

export function addAmounts(left: WideAccountAmount, right: WideAccountAmount): WideAccountAmount {
  const out: number[] = [];
  let carry = 0;
  const width = Math.max(left.length, right.length);
  for (let index = 0; index < width; index++) {
    const sum = (left[index] ?? 0) + (right[index] ?? 0) + carry;
    out.push(sum & 255);
    carry = sum >>> 8;
  }
  if (carry !== 0) out.push(carry);
  return trim(out);
}

/** Caller has already checked left >= right. No modular underflow is allowed. */
export function subtractAmounts(
  left: WideAccountAmount,
  right: WideAccountAmount,
): WideAccountAmount {
  const out: number[] = [];
  let borrow = 0;
  for (let index = 0; index < left.length; index++) {
    const difference = left[index]! - (right[index] ?? 0) - borrow;
    out.push(difference < 0 ? difference + 256 : difference);
    borrow = difference < 0 ? 1 : 0;
  }
  if (borrow !== 0 || right.length > left.length) throw new Error('INTERNAL_AMOUNT');
  return trim(out);
}

function decimalAmount(decimal: string): WideAccountAmount {
  const out = [0];
  for (let index = 0; index < decimal.length; index++) {
    let carry = decimal.charCodeAt(index) - 48;
    for (let position = 0; position < out.length; position++) {
      const value = out[position]! * 10 + carry;
      out[position] = value & 255;
      carry = value >>> 8;
    }
    while (carry !== 0) {
      out.push(carry & 255);
      carry >>>= 8;
    }
  }
  return trim(out);
}

/** Up to 320 bits for LE256 * u64; every byte product/carry stays <= 65535. */
export function multiplyAmountByU64(amount: WideAccountAmount, units: string): WideAccountAmount {
  const multiplier = decimalAmount(units);
  const out = new Array<number>(amount.length + multiplier.length + 1).fill(0);
  for (let i = 0; i < amount.length; i++) {
    let carry = 0;
    for (let j = 0; j < multiplier.length; j++) {
      const value = out[i + j]! + amount[i]! * multiplier[j]! + carry;
      out[i + j] = value & 255;
      carry = value >>> 8;
    }
    let position = i + multiplier.length;
    while (carry !== 0) {
      const value = out[position]! + carry;
      out[position] = value & 255;
      carry = value >>> 8;
      position++;
    }
  }
  return trim(out);
}

export function compareAccountU64(left: string, right: string): number {
  if (left.length !== right.length) return left.length < right.length ? -1 : 1;
  return left === right ? 0 : left < right ? -1 : 1;
}

/** Both strings are canonical u64 and caller has checked left >= right. */
export function subtractAccountU64(left: string, right: string): string {
  let out = '';
  let borrow = 0;
  for (let offset = 0; offset < left.length; offset++) {
    const a = left.charCodeAt(left.length - 1 - offset) - 48;
    const b = offset < right.length ? right.charCodeAt(right.length - 1 - offset) - 48 : 0;
    const difference = a - b - borrow;
    out = String.fromCharCode(48 + (difference < 0 ? difference + 10 : difference)) + out;
    borrow = difference < 0 ? 1 : 0;
  }
  if (borrow !== 0 || right.length > left.length) throw new Error('INTERNAL_SEQUENCE');
  return out.replace(/^0+(?=.)/, '');
}

/** Caller rejects maximumAccountU64 before incrementing. */
export function incrementAccountU64(value: string): string {
  let out = '';
  let carry = 1;
  for (let index = value.length - 1; index >= 0; index--) {
    const digit = value.charCodeAt(index) - 48 + carry;
    out = String.fromCharCode(48 + (digit === 10 ? 0 : digit)) + out;
    carry = digit === 10 ? 1 : 0;
  }
  return carry === 0 ? out : '1' + out;
}
