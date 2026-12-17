import { ParsedTypedDataActionData } from '@rabby-wallet/rabby-action';
export declare const getActionTypeText: (data: ParsedTypedDataActionData | null) => string;
export declare function normalizeTypeData(data: {
    primaryType: string;
    types: Record<string, any>;
    domain: Record<string, any>;
    message: Record<string, any>;
}): {
    primaryType: string;
    types: Record<string, any>;
    domain: Record<string, any>;
    message: Record<string, any>;
};
