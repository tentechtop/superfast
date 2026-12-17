import React from 'react';
export interface EIP6963ProviderInfo {
    uuid: string;
    name: string;
    icon: string;
    rdns: string;
}
interface Props {
    onBack(): void;
    providers?: EIP6963ProviderInfo[];
    onSelect?(info?: EIP6963ProviderInfo): void;
}
export declare const SelectWallet: React.FC<Props>;
export {};
