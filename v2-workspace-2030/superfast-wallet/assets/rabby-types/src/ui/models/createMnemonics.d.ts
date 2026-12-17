import { RootModel } from '.';
import { RabbyRootState } from '../store';
interface IState {
    mnemonics: string;
    step: 'risk-check' | 'display';
}
export declare const createMnemonics: {
    name?: string | undefined;
    state: IState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        getAllHDKeyrings(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        prepareMnemonicsAsync(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        cleanCreateAsync(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        stepTo(this: import("@rematch/core").ModelEffectThisTyped, step: IState['step'], store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        reset(this: import("@rematch/core").ModelEffectThisTyped): void;
    };
} & {
    reducers: {
        setField(state: IState, payload: Partial<IState>): {
            mnemonics: string;
            step: 'risk-check' | 'display';
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<IState>;
}) & {
    selectors: (slice: import("@rematch/select").Slicer<IState, import("@rematch/core").RematchRootState<RootModel>>) => {
        /**
         * @description it would be only "selected" on referenced due to selectors' feature
         * @returns
         */
        randomMnemonics(): (state: import("@rematch/core").RematchRootState<RootModel>) => string[];
        allHDKeyrings(): (rootState: RabbyRootState) => import("../../background/service/keyring").DisplayedKeryring[];
    };
};
export {};
