/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ParsedTypedDataActionData } from '@rabby-wallet/rabby-action';
import { ApproveTokenRequireData } from '@rabby-wallet/rabby-action';
declare const Permit: ({ data, requireData, chain, engineResults, }: {
    data: ParsedTypedDataActionData['permit'];
    requireData: ApproveTokenRequireData;
    chain?: Chain | undefined;
    engineResults: Result[];
}) => JSX.Element;
export default Permit;
