/**
 * Regex for input number
 * 1. Can't have more than one dot
 * 2. Can't have more than one leading zero
 * 3. Can't have non-numeric characters
 */
export declare const INPUT_NUMBER_RE: RegExp;
export declare const filterNumber: (value?: string) => string;
