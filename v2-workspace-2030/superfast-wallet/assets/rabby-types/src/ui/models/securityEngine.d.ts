import { RuleConfig, Level, UserData } from '@rabby-wallet/rabby-security-engine/dist/rules';
import { RootModel } from '.';
interface State {
    userData: UserData;
    rules: RuleConfig[];
    currentTx: {
        processedRules: string[];
        ruleDrawer: {
            selectRule: {
                ruleConfig: RuleConfig;
                value?: number | string | boolean;
                level?: Level;
                ignored: boolean;
            } | null;
            visible: boolean;
        };
    };
}
export declare const securityEngine: {
    name?: string | undefined;
    state: State;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        init(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        resetCurrentTx(this: import("@rematch/core").ModelEffectThisTyped): void;
        openRuleDrawer(this: import("@rematch/core").ModelEffectThisTyped, rule: {
            ruleConfig: RuleConfig;
            value?: number | string | boolean;
            level?: Level;
            ignored: boolean;
        }): void;
        closeRuleDrawer(this: import("@rematch/core").ModelEffectThisTyped): void;
        processAllRules(this: import("@rematch/core").ModelEffectThisTyped, ids: string[]): void;
        unProcessRule(this: import("@rematch/core").ModelEffectThisTyped, id: any, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): void;
        processRule(this: import("@rematch/core").ModelEffectThisTyped, id: string, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): void;
    };
} & {
    reducers: {
        setField(state: State, payload: Partial<State>): {
            userData: UserData;
            rules: RuleConfig[];
            currentTx: {
                processedRules: string[];
                ruleDrawer: {
                    selectRule: {
                        ruleConfig: RuleConfig;
                        value?: number | string | boolean;
                        level?: Level;
                        ignored: boolean;
                    } | null;
                    visible: boolean;
                };
            };
        };
        updateCurrentTx(state: State, payload: Partial<State['currentTx']>): {
            currentTx: {
                processedRules: string[];
                ruleDrawer: {
                    selectRule: {
                        ruleConfig: RuleConfig;
                        value?: number | string | boolean;
                        level?: Level;
                        ignored: boolean;
                    } | null;
                    visible: boolean;
                };
            };
            userData: UserData;
            rules: RuleConfig[];
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<State>;
}) & ({} | {
    selectors: import("@rematch/select").ModelSelectorsFactory<RootModel, Record<string, never>, State>;
} | {
    selectors: import("@rematch/select").ModelSelectorFactories<RootModel, Record<string, never>, State>;
});
export {};
