import { RootModel, RabbyDispatch, RabbyRootState } from './models';
import { connect, TypedUseSelectorHook } from 'react-redux';
declare const store: import("@rematch/core").RematchStore<RootModel, Record<string, never>>;
export type { RabbyRootState };
export { connect as connectStore };
export declare const useRabbyDispatch: () => RabbyDispatch;
export declare const useRabbySelector: TypedUseSelectorHook<RabbyRootState>;
export declare function useRabbyGetter<Selected = unknown>(selector: (select: typeof store['select']) => (state: RabbyRootState) => Selected): Selected;
export default store;
