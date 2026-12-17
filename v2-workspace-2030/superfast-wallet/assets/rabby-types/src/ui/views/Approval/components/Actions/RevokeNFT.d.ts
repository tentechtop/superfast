/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { RevokeNFTRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
declare const RevokeNFT: ({ data, requireData, chain, }: {
    data: ParsedTransactionActionData['revokeNFT'];
    requireData: RevokeNFTRequireData;
    chain: Chain;
    engineResults: Result[];
}) => JSX.Element;
export default RevokeNFT;
