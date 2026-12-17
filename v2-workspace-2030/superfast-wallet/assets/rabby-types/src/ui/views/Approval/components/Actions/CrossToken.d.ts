/// <reference types="react" />
import { Result } from '@rabby-wallet/rabby-security-engine';
import { SwapRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
import { Chain } from 'background/service/openapi';
declare const Swap: ({ data, requireData, chain, engineResults, }: {
    data: ParsedTransactionActionData['crossToken'];
    requireData: SwapRequireData;
    chain: Chain;
    engineResults: Result[];
}) => JSX.Element;
export default Swap;
