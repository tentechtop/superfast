/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { BatchRevokePermit2RequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
export declare const BatchRevokePermit2: ({ data, requireData, chain, }: {
    data: ParsedTransactionActionData['permit2BatchRevokeToken'];
    requireData: BatchRevokePermit2RequireData;
    chain: Chain;
    raw?: Record<string, string | number> | undefined;
    engineResults: Result[];
    onChange?(tx: Record<string, any>): void;
}) => JSX.Element;
