import { SecurityCheckResponse } from '@rabby-wallet/rabby-api/dist/types';
import { ParsedMessage } from '@spruceid/siwe-parser';
export declare const detectSIWE: (message: string) => {
    isSIWEMessage: boolean;
    parsedMessage: ParsedMessage;
} | {
    isSIWEMessage: boolean;
    parsedMessage: null;
};
export declare const checkSIWEDomain: (origin: string, parsedMessage: ParsedMessage) => boolean;
export declare const checkSIWEAddress: (address: string, parsedMessage: ParsedMessage) => boolean;
export declare const genSecurityCheckMessage: ({ alert, status, }: {
    alert: string;
    status: 'warning' | 'forbidden';
}) => SecurityCheckResponse;
