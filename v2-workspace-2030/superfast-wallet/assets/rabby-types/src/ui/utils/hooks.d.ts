import { Approval } from 'background/service/notification';
import { LedgerHDPathType } from '@/ui/utils/ledger';
export declare const useApproval: () => readonly [() => Promise<Approval>, (data?: any, stay?: boolean, forceReject?: boolean, approvalId?: string) => Promise<void>, (err?: any, stay?: boolean, isInternal?: boolean) => Promise<void>];
export declare const useSelectOption: <T>({ options, defaultValue, onChange, value, }: {
    options: T[];
    defaultValue?: T[] | undefined;
    onChange?: ((arg: T[]) => void) | undefined;
    value?: T[] | undefined;
}) => readonly [T[], (i: number) => void, (i: number) => void, (i: number) => void, () => void, number[]];
export declare const useWalletRequest: <TReqArgs extends any[] = any[], TRet = any>(requestFn: (...args: TReqArgs) => TRet | Promise<TRet>, { onSuccess, onError, }: {
    onSuccess?(ret: TRet, opts: {
        args: TReqArgs;
    }): void;
    onError?(arg: Error): void;
}) => readonly [(...args: TReqArgs) => Promise<void>, boolean, any, any];
export interface UseHoverOptions {
    mouseEnterDelayMS?: number;
    mouseLeaveDelayMS?: number;
}
export type HoverProps = Pick<React.HTMLAttributes<HTMLElement>, 'onMouseEnter' | 'onMouseLeave'>;
export declare const useHover: ({ mouseEnterDelayMS, mouseLeaveDelayMS, }?: UseHoverOptions) => [boolean, HoverProps, () => void];
export declare const useAlias: (address: string) => readonly [string | undefined, (alias: string) => Promise<void>];
export declare const useBalance: (address: string) => readonly [number | undefined];
export declare const useAddressSource: ({ type, brandName, byImport, address, }: {
    type: string;
    brandName: string;
    byImport?: boolean | undefined;
    address?: string | undefined;
}) => string;
export declare const useAccountInfo: (type: string, address: string, brand?: string) => {
    address: string;
    hdPathType: LedgerHDPathType;
    hdPathTypeLabel: string;
    index: number;
} | undefined;
