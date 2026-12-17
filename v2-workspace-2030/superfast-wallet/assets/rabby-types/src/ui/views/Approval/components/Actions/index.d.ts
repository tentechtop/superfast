/// <reference types="react" />
import { ActionRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { Chain, ExplainTxResponse } from 'background/service/openapi';
declare const Actions: ({ data, requireData, chain, engineResults, txDetail, raw, onChange, isSpeedUp, origin, originLogo, }: {
    data: ParsedTransactionActionData;
    requireData: ActionRequireData;
    chain: Chain;
    engineResults: Result[];
    txDetail: ExplainTxResponse;
    raw: Record<string, string | number>;
    onChange(tx: Record<string, any>): void;
    isSpeedUp: boolean;
    origin?: string | undefined;
    originLogo?: string | undefined;
}) => JSX.Element;
export default Actions;
