/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ContractRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
declare const AssetOrder: ({ data, requireData, chain, engineResults, sender, }: {
    data: ParsedTransactionActionData['assetOrder'];
    requireData: ContractRequireData;
    chain: Chain;
    engineResults: Result[];
    sender: string;
}) => JSX.Element;
export default AssetOrder;
