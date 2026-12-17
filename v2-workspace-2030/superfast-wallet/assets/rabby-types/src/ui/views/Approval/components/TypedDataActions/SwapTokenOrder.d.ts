/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ParsedTypedDataActionData } from '@rabby-wallet/rabby-action';
import { SwapTokenOrderRequireData } from '@rabby-wallet/rabby-action';
declare const Permit: ({ data, requireData, chain, engineResults, }: {
    data: ParsedTypedDataActionData['swapTokenOrder'];
    requireData: SwapTokenOrderRequireData;
    chain: Chain;
    engineResults: Result[];
}) => JSX.Element;
export default Permit;
