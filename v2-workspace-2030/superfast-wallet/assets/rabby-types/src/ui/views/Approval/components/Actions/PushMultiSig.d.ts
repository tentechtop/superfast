/// <reference types="react" />
import { PushMultiSigAction } from '@rabby-wallet/rabby-api/dist/types';
import { Chain } from 'background/service/openapi';
import { PushMultiSigRequireData } from '@rabby-wallet/rabby-action';
declare const PushMultiSig: ({ data, requireData, chain, }: {
    data: PushMultiSigAction;
    requireData: PushMultiSigRequireData;
    chain: Chain;
}) => JSX.Element;
export default PushMultiSig;
