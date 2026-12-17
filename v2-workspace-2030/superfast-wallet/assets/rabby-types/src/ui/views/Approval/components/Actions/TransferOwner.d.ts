/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ParsedTransactionActionData, TransferOwnerRequireData } from '@rabby-wallet/rabby-action';
declare const TransferOwner: ({ data, requireData, chain, engineResults, }: {
    data: ParsedTransactionActionData['transferOwner'];
    requireData: TransferOwnerRequireData;
    chain: Chain;
    engineResults: Result[];
}) => JSX.Element;
export default TransferOwner;
