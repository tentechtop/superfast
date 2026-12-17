import { ConnectedSite } from '@/background/service/permission';
import { RootModel } from '.';
import { CHAINS_ENUM } from '@/constant';
import { RabbyRootState } from '../store';
import { Chain } from '@debank/common';
import { TestnetChain } from '@/background/service/customTestnet';
type IState = {
    currentConnection: ConnectedSite | null | undefined;
    gnosisPendingCount: number;
    gnosisNetworkIds: string[];
    mainnetList: Chain[];
    testnetList: TestnetChain[];
};
export declare const chains: {
    name?: string | undefined;
    state: IState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        init(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): void;
        /**
         * @description get all chains current account could access, vary them and sort them
         */
        getOrderedChainList(this: import("@rematch/core").ModelEffectThisTyped, opts: {
            supportChains?: CHAINS_ENUM[];
        }, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<{
            matteredList: Chain[];
            unmatteredList: Chain[];
            firstChain: Chain;
        }>;
    };
} & {
    reducers: {
        setField(state: IState, payload: Partial<IState>): {
            currentConnection: ConnectedSite | null | undefined;
            gnosisPendingCount: number;
            gnosisNetworkIds: string[];
            mainnetList: Chain[];
            testnetList: TestnetChain[];
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<IState>;
}) & {
    selectors: (slice: import("@rematch/select").Slicer<IState, import("@rematch/core").RematchRootState<RootModel>>) => {
        isCurrentAccountGnosis(): (rootState: RabbyRootState) => boolean;
        isShowGnosisWrongChainAlert(): (state: import("@rematch/core").RematchRootState<RootModel>) => boolean;
    };
};
export {};
