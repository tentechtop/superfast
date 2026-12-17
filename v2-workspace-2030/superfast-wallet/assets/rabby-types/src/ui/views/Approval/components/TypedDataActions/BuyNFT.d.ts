/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ContractRequireData, ParsedTypedDataActionData } from '@rabby-wallet/rabby-action';
declare const BuyNFT: ({ data, requireData, chain, engineResults, sender, }: {
    data: ParsedTypedDataActionData['buyNFT'];
    requireData: ContractRequireData;
    chain: Chain;
    engineResults: Result[];
    sender: string;
}) => JSX.Element;
export default BuyNFT;
