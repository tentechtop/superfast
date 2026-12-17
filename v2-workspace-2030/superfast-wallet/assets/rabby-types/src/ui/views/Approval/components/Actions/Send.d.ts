/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { SendRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
declare const Send: ({ data, requireData, chain, engineResults, }: {
    data: ParsedTransactionActionData['send'];
    requireData: SendRequireData;
    chain: Chain;
    engineResults: Result[];
}) => JSX.Element;
export default Send;
