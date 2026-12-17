/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { CancelTxRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
declare const CancelTx: ({ data, requireData, raw, }: {
    data: ParsedTransactionActionData['cancelTx'];
    requireData: CancelTxRequireData;
    chain: Chain;
    raw: Record<string, string | number>;
    engineResults: Result[];
    onChange(tx: Record<string, any>): void;
}) => JSX.Element;
export default CancelTx;
