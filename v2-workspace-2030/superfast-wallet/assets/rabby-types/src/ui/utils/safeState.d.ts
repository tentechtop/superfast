import { Dispatch, SetStateAction } from 'react';
type SetStateFn<T> = Dispatch<SetStateAction<T | undefined>>;
type SafeSetState<T> = [T | undefined, SetStateFn<T>];
export declare const useSafeState: <T = undefined>(initialState?: T | (() => T | undefined) | undefined) => SafeSetState<T>;
export {};
