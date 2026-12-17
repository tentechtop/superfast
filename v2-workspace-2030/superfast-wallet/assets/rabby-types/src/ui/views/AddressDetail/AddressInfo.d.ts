/// <reference types="react" />
import './style.less';
type Props = {
    address: string;
    type: string;
    brandName: string;
    source: string;
};
export declare const AddressInfo: import("react-redux").ConnectedComponent<({ address, type, brandName, source }: Props) => JSX.Element, Omit<Props, never> & import("react-redux").ConnectProps>;
export {};
