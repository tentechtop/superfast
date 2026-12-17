/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ParsedTransactionActionData, SwapRequireData } from '@rabby-wallet/rabby-action';
declare const MultiSwap: ({ data, requireData, chain, engineResults, sender, }: {
    data: ParsedTransactionActionData['multiSwap'];
    requireData: SwapRequireData;
    chain: Chain;
    engineResults: Result[];
    sender: string;
}) => JSX.Element;
export default MultiSwap;
