import React from 'react';
interface Props {
    className?: string;
    selectChainId: string | null;
    visible: boolean;
    onEmptyAssets: (isEmpty: boolean) => void;
    isTestnet?: boolean;
}
export declare const AssetListContainer: React.FC<Props>;
export {};
