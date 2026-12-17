import React from 'react';
type SupportOrigin = {
    origin: string;
    text: string;
};
type SupportSelector = {
    chainId: string;
    contractAddress?: string;
    selector?: string;
};
interface Props {
    data: SupportOrigin | SupportSelector;
}
export declare const NoActionAlert: React.FC<Props>;
export {};
