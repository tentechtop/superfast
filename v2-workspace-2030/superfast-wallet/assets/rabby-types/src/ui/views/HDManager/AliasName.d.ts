import React from 'react';
interface Props {
    address: string;
    aliasName?: string;
    cacheAliasName?: string;
    onChange: (value: string) => void;
    disabled?: boolean;
}
export declare const AliasName: React.FC<Props>;
export {};
