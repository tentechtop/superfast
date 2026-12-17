/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { BatchApproveTokenRequireData, ParsedTypedDataActionData } from '@rabby-wallet/rabby-action';
declare const Permit2: ({ data, requireData, chain, engineResults, }: {
    data: ParsedTypedDataActionData['batchPermit2'];
    requireData: BatchApproveTokenRequireData;
    chain: Chain;
    engineResults: Result[];
}) => JSX.Element;
export default Permit2;
