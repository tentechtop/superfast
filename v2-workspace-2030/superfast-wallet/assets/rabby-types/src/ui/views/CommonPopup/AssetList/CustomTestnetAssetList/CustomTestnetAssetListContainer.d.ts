import React from 'react';
interface Props {
    className?: string;
    visible: boolean;
    onEmptyAssets: (isEmpty: boolean) => void;
    selectChainId?: string | null;
}
export declare const CustomTestnetAssetListContainer: React.FC<Props>;
export {};
