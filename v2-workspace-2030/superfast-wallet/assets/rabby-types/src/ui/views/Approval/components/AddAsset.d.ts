/// <reference types="react" />
interface AddAssetProps {
    data: {
        type: string;
        options: {
            address: string;
            symbol: string;
            decimals: number;
            image: string;
        };
    };
    session: {
        origin: string;
        icon: string;
        name: string;
    };
}
declare const AddAsset: ({ params }: {
    params: AddAssetProps;
}) => JSX.Element;
export default AddAsset;
