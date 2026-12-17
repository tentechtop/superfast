/// <reference types="react" />
import { Result } from '@rabby-wallet/rabby-security-engine';
declare const RuleResult: ({ rule, collectList, popularLevel, ignored, hasSafe, hasForbidden, userListResult, onSelect, onEditUserList, }: {
    rule: {
        id: string;
        desc: string;
        result: Result | null;
    };
    collectList: {
        name: string;
        logo_url: string;
    }[];
    popularLevel: string | null;
    ignored: boolean;
    hasSafe: boolean;
    hasForbidden: boolean;
    userListResult?: Result | undefined;
    onSelect(rule: {
        id: string;
        desc: string;
        result: Result | null;
    }): void;
    onEditUserList(): void;
}) => JSX.Element;
export default RuleResult;
