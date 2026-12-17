import { RootModel } from '.';
import { Chain } from '@/types/chain';
interface State {
    password?: string;
    seedPhrase?: string;
    privateKey?: string;
    gnosis?: {
        address: string;
        chainList: Chain[];
    };
    passphrase?: string;
    clearKeyringId?: number;
}
export declare const newUserGuide: {
    name?: string | undefined;
    state: State;
} & ({} | {
    effects: import("@rematch/core").ModelEffects<RootModel>;
} | {
    effects: import("@rematch/core").ModelEffectsCreator<RootModel>;
}) & {
    reducers: {
        setState(state: State, payload: Partial<State>): {
            password?: string | undefined;
            seedPhrase?: string | undefined;
            privateKey?: string | undefined;
            gnosis?: {
                address: string;
                chainList: Chain[];
            } | undefined;
            passphrase?: string | undefined;
            clearKeyringId?: number | undefined;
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
