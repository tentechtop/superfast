export function parseSFAST(value: string): string;
export function decode58(value: string, length: number): Uint8Array;
export function parseRecipient(
  value: string,
  network: { chainID: string; chainIdentity: string },
): { to: string; amountLamports?: string };
export function address(value: string): string;
