/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { SendNFTRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
declare const SendNFT: ({ data, requireData, chain, engineResults, }: {
    data: ParsedTransactionActionData['sendNFT'];
    requireData: SendNFTRequireData;
    chain: Chain;
    engineResults: Result[];
}) => JSX.Element;
export default SendNFT;
