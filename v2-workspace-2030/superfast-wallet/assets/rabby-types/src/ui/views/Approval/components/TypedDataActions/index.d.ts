/// <reference types="react" />
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ActionRequireData, ParsedTypedDataActionData } from '@rabby-wallet/rabby-action';
import { Chain } from '@debank/common';
import { ParseCommonResponse } from '@rabby-wallet/rabby-api/dist/types';
declare const Actions: ({ data, requireData, chain, engineResults, raw, message, origin, originLogo, typedDataActionData, }: {
    data: ParsedTypedDataActionData | null;
    requireData: ActionRequireData;
    chain?: Chain | undefined;
    engineResults: Result[];
    raw: Record<string, any>;
    message: string;
    origin: string;
    originLogo?: string | undefined;
    typedDataActionData?: ParseCommonResponse | null | undefined;
}) => JSX.Element;
export default Actions;
