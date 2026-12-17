export declare const parseSignTypedDataMessage: (raw: string | object) => any;
export declare const filterPrimaryType: ({ primaryType, types, message, }: {
    primaryType: string;
    types: Record<string, any>;
    message: Record<string, any>;
}) => Record<string, string>;
