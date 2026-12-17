/// <reference types="react" />
import { SignMultiSigActions } from '@rabby-wallet/rabby-api/dist/types';
import { Chain } from 'background/service/openapi';
import { MultiSigRequireData } from '@rabby-wallet/rabby-action';
import { Result } from '@rabby-wallet/rabby-security-engine';
declare const PushMultiSig: ({ data, requireData, chain, }: {
    data: SignMultiSigActions;
    requireData: MultiSigRequireData;
    chain?: Chain | undefined;
    engineResults: Result[];
}) => JSX.Element;
export default PushMultiSig;
