/// <reference types="react" />
import { SwitchEthereumChainParams } from './type';
interface SwitchChainProps {
    data: SwitchEthereumChainParams[];
    session: {
        origin: string;
        icon: string;
        name: string;
    };
}
declare const SwitchChain: ({ params }: {
    params: SwitchChainProps;
}) => JSX.Element;
export default SwitchChain;
