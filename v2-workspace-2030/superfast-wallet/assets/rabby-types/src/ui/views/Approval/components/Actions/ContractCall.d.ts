/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ContractCallRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
declare const ContractCall: ({ requireData, chain, engineResults, }: {
    data: ParsedTransactionActionData['contractCall'];
    requireData: ContractCallRequireData;
    chain: Chain;
    raw: Record<string, string | number>;
    engineResults: Result[];
    onChange(tx: Record<string, any>): void;
}) => JSX.Element;
export default ContractCall;
