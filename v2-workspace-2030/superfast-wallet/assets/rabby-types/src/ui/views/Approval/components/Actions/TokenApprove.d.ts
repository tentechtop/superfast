/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ApproveTokenRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
declare const TokenApprove: ({ data, requireData, chain, engineResults, raw, onChange, }: {
    data: ParsedTransactionActionData['approveToken'];
    requireData: ApproveTokenRequireData;
    chain: Chain;
    raw: Record<string, string | number>;
    engineResults: Result[];
    onChange(tx: Record<string, any>): void;
}) => JSX.Element;
export default TokenApprove;
