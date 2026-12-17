/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ApproveNFTRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
declare const ApproveNFT: ({ data, requireData, chain, engineResults, }: {
    data: ParsedTransactionActionData['approveNFT'];
    requireData: ApproveNFTRequireData;
    chain: Chain;
    engineResults: Result[];
}) => JSX.Element;
export default ApproveNFT;
