/// <reference types="react" />
import { VerifyAddressAction } from '@rabby-wallet/rabby-api/dist/types';
import { Result } from '@rabby-wallet/rabby-security-engine';
declare const VerifyAddress: ({ data, }: {
    data: VerifyAddressAction;
    engineResults: Result[];
}) => JSX.Element;
export default VerifyAddress;
