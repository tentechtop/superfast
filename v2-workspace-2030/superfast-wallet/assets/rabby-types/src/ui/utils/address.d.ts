export declare const ellipsis: (text: string) => string;
export declare const ellipsisAddress: (text: string) => string;
export declare const enum AddressType {
    EOA = "EOA",
    CONTRACT = "CONTRACT",
    UNKNOWN = "UNKNOWN"
}
export type Hex = `0x${string}`;
export declare function add0x(hexadecimal: string): Hex;
export declare function isStrictHexString(value: unknown): value is Hex;
