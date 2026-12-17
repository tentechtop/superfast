/// <reference types="react" />
import './style.less';
type AddressDeleteProps = {
    brandName?: string;
    type: string;
    address: string;
    source: string;
};
export declare const AddressDelete: ({ type, address, brandName, }: AddressDeleteProps) => JSX.Element;
export {};
