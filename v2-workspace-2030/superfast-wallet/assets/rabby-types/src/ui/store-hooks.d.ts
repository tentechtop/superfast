export declare function useAccount(): readonly [import("../background/service/preference").Account | null, ((payload: {
    currentAccount: import("../background/service/preference").Account | null;
}) => import("@rematch/core").Action<{
    currentAccount: import("../background/service/preference").Account | null;
}, void>) & {
    isEffect: false;
}];
/**
 * @description check if current wallet should display about tip mnemonic
 */
export declare function useIsShowMnemonic(): boolean;
