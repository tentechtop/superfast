/// <reference types="react" />
import { Chain } from 'background/service/openapi';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { ContractRequireData, ContractCallRequireData } from '@rabby-wallet/rabby-action';
type CommonActions = {
    title: string;
    desc: string;
    is_asset_changed: boolean;
    is_involving_privacy: boolean;
    receiver?: string;
    from?: string;
};
export declare const CommonAction: ({ data, requireData, chain, engineResults, }: {
    data: CommonActions;
    requireData?: ContractCallRequireData | ContractRequireData | undefined;
    chain?: Chain | undefined;
    engineResults: Result[];
}) => JSX.Element;
export {};
