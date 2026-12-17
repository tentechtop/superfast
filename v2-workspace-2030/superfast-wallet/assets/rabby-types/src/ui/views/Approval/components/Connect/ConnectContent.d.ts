/// <reference types="react" />
import { CHAINS_ENUM } from 'consts';
interface ConnectProps {
    params: any;
    onChainChange?(chain: CHAINS_ENUM): void;
    defaultChain?: CHAINS_ENUM;
}
export declare const ConnectContent: (props: ConnectProps) => JSX.Element;
export {};
