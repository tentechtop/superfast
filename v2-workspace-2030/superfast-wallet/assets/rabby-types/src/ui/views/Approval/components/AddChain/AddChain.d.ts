/// <reference types="react" />
import { AddEthereumChainParams } from './type';
interface AddChainProps {
    data: AddEthereumChainParams[];
    session: {
        origin: string;
        icon: string;
        name: string;
    };
}
declare const AddChain: ({ params }: {
    params: AddChainProps;
}) => JSX.Element;
export default AddChain;
