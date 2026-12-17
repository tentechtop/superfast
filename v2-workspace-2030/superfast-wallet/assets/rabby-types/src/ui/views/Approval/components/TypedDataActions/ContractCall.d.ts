/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ParsedTypedDataActionData } from '@rabby-wallet/rabby-action';
import { ContractRequireData } from '@rabby-wallet/rabby-action';
declare const ContractCall: ({ requireData, chain, raw, engineResults, }: {
    data: ParsedTypedDataActionData['contractCall'];
    requireData: ContractRequireData;
    chain: Chain;
    raw: Record<string, string | number>;
    engineResults: Result[];
}) => JSX.Element;
export default ContractCall;
