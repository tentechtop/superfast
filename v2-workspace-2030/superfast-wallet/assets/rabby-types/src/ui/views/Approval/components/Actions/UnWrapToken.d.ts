/// <reference types="react" />
import { Result } from '@rabby-wallet/rabby-security-engine';
import { WrapTokenRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
import { Chain } from 'background/service/openapi';
declare const UnWrapToken: ({ data, requireData, chain, engineResults, }: {
    data: ParsedTransactionActionData['wrapToken'];
    requireData: WrapTokenRequireData;
    chain: Chain;
    engineResults: Result[];
}) => JSX.Element;
export default UnWrapToken;
