/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ParsedTypedDataActionData } from '@rabby-wallet/rabby-action';
import { ContractRequireData } from '@rabby-wallet/rabby-action';
declare const ApproveNFT: ({ data, requireData, chain, engineResults, sender, }: {
    data: ParsedTypedDataActionData['sellNFT'];
    requireData: ContractRequireData;
    chain: Chain;
    engineResults: Result[];
    sender: string;
}) => JSX.Element;
export default ApproveNFT;
