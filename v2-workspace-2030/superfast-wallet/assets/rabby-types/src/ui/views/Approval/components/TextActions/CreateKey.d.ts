/// <reference types="react" />
import { CreateKeyAction } from '@rabby-wallet/rabby-api/dist/types';
import { Result } from '@rabby-wallet/rabby-security-engine';
declare const CreateKey: ({ data, }: {
    data: CreateKeyAction;
    engineResults: Result[];
}) => JSX.Element;
export default CreateKey;
