import { UserData, ContextActionData, RuleConfig } from '@rabby-wallet/rabby-security-engine/dist/rules';
export declare const useSecurityEngine: (nonce?: number) => {
    rules: RuleConfig[];
    userData: UserData;
    executeEngine: (actionData: ContextActionData) => Promise<import("@rabby-wallet/rabby-security-engine").Result[]>;
    updateUserData: (data: UserData) => Promise<void>;
};
