/// <reference types="react" />
import { Chain, ExplainTxResponse } from 'background/service/openapi';
import { Account } from 'background/service/preference';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ActionRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
export declare const normalizeTxParams: (tx: any) => any;
export declare const TxTypeComponent: ({ actionRequireData, actionData, chain, isReady, raw, onChange, isSpeedUp, engineResults, origin, originLogo, txDetail: oldTxDetail, }: {
    actionRequireData: ActionRequireData;
    actionData: ParsedTransactionActionData;
    chain: Chain;
    isReady: boolean;
    txDetail: ExplainTxResponse;
    raw: Record<string, string | number>;
    onChange(data: Record<string, any>): void;
    isSpeedUp: boolean;
    engineResults: Result[];
    origin?: string | undefined;
    originLogo?: string | undefined;
}) => JSX.Element;
interface SignTxProps<TData extends any[] = any[]> {
    params: {
        session: {
            origin: string;
            icon: string;
            name: string;
        };
        data: TData;
        isGnosis?: boolean;
        account?: Account;
        $ctx?: any;
    };
    origin?: string;
}
declare const SignTxWrap: (props: SignTxProps) => JSX.Element;
export default SignTxWrap;
