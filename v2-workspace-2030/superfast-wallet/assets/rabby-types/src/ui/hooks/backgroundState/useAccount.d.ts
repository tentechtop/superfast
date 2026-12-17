export declare function useCurrentAccount(options?: {
    onChanged?: (ctx: {
        reason: 'aliasName' | 'currentAccount';
        address: string;
    }) => void;
}): import("../../../background/service/preference").Account | null;
export declare function useSubscribeCurrentAccountChanged(): void;
/**
 * @description reload whole page on current account changed
 */
export declare function useReloadPageOnCurrentAccountChanged(): void;
