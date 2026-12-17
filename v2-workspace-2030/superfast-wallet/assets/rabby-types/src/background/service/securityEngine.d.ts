import { UserData, RuleConfig, Threshold, ContextActionData, ContractAddress } from '@rabby-wallet/rabby-security-engine/dist/rules';
import Engine from '@rabby-wallet/rabby-security-engine';
export interface SecurityEngineStore {
    userData: UserData;
    rules: UserRuleConfig[];
}
interface UserRuleConfig {
    id: string;
    enable: boolean;
    customThreshold: Threshold;
}
declare class SecurityEngineService {
    store: SecurityEngineStore;
    rules: RuleConfig[];
    engine: Engine | null;
    init: () => Promise<void>;
    execute: (actionData: ContextActionData) => Promise<import("@rabby-wallet/rabby-security-engine").Result[]>;
    getRules: () => RuleConfig[];
    getUserData: () => UserData;
    updateUserData: (data: UserData) => void;
    getOriginWhitelist: () => string[];
    addOriginWhitelist: (origin: string) => void;
    removeOriginWhitelist: (origin: string) => void;
    getOriginBlacklist: () => string[];
    addContractBlacklist: (contract: ContractAddress) => void;
    addContractWhitelist: (contract: ContractAddress) => void;
    removeContractWhitelist: (contract: ContractAddress) => void;
    removeContractBlacklistFromAllChains: (contract: ContractAddress) => void;
    removeContractBlacklist: (contract: ContractAddress) => void;
    addAddressWhitelist: (address: string) => void;
    removeAddressWhitelist: (address: string) => void;
    addAddressBlacklist: (address: string) => void;
    removeAddressBlacklist: (address: string) => void;
    addOriginBlacklist: (origin: string) => void;
    removeOriginBlacklist: (origin: string) => void;
    enableRule: (id: string) => void;
    disableRule: (id: string) => void;
    reloadRules: (rules: UserRuleConfig[]) => void;
}
declare const _default: SecurityEngineService;
export default _default;
