/// <reference types="react" />
import { Result } from '@rabby-wallet/rabby-security-engine';
import { RuleConfig, UserData } from '@rabby-wallet/rabby-security-engine/dist/rules';
interface Props {
    origin: string;
    logo: string;
    userData: UserData;
    rules: RuleConfig[];
    processedRules: string[];
    hasSafe: boolean;
    hasForbidden: boolean;
    onChange(): void;
    onUpdateSecurityEngine(): void;
    onIgnore(id: string): void;
    onUndo(id: string): void;
    onRuleEnableStatusChange(id: string, value: boolean): void;
    ruleResult?: Result;
}
declare const UserDataList: ({ origin, logo, userData, ruleResult, rules, processedRules, hasSafe, hasForbidden, onChange, onUpdateSecurityEngine, onIgnore, onUndo, onRuleEnableStatusChange, }: Props) => JSX.Element;
export default UserDataList;
