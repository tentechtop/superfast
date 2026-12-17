import { CHAINS_ENUM } from 'consts';
import React from 'react';
import './style.less';
interface CurrentConnectionProps {
    onChainChange?: (chain: CHAINS_ENUM) => void;
}
export declare const CurrentConnection: React.MemoExoticComponent<(props: CurrentConnectionProps) => JSX.Element>;
export {};
