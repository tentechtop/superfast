/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ApproveNFTRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
declare const RevokeNFTCollection: ({ data, requireData, chain, }: {
    data: ParsedTransactionActionData['approveNFTCollection'];
    requireData: ApproveNFTRequireData;
    chain: Chain;
    engineResults: Result[];
}) => JSX.Element;
export default RevokeNFTCollection;
