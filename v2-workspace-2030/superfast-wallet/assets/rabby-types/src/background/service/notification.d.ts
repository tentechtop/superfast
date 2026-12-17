/// <reference types="node" />
import { Windows } from 'webextension-polyfill';
import Events from 'events';
import { EthereumProviderError } from 'eth-rpc-errors/dist/classes';
import { KEYRING_CATEGORY } from 'consts';
type IApprovalComponents = typeof import('@/ui/views/Approval/components');
type IApprovalComponent = IApprovalComponents[keyof IApprovalComponents];
export interface Approval {
    id: string;
    taskId: number | null;
    signingTxId?: string;
    data: {
        params?: import('react').ComponentProps<IApprovalComponent>['params'];
        origin?: string;
        approvalComponent: keyof IApprovalComponents;
        requestDefer?: Promise<any>;
        approvalType?: string;
    };
    winProps: any;
    resolve?(params?: any): void;
    reject?(err: EthereumProviderError<any>): void;
}
export type StatsData = {
    signed: boolean;
    signedSuccess: boolean;
    submit: boolean;
    submitSuccess: boolean;
    type: string;
    chainId: string;
    category: KEYRING_CATEGORY;
    preExecSuccess: boolean;
    createdBy: string;
    source: any;
    trigger: any;
    reported: boolean;
    signMethod?: string;
    networkType?: string;
};
declare class NotificationService extends Events {
    currentApproval: Approval | null;
    dappManager: Map<string, {
        lastRejectTimestamp: number;
        lastRejectCount: number;
        blockedTimestamp: number;
        isBlocked: boolean;
    }>;
    _approvals: Approval[];
    notifiWindowId: null | number;
    isLocked: boolean;
    currentRequestDeferFn?: () => void;
    statsData: StatsData | undefined;
    get approvals(): Approval[];
    set approvals(val: Approval[]);
    constructor();
    activeFirstApproval: () => Promise<void>;
    deleteApproval: (approval: any) => void;
    getApproval: () => Approval | null;
    resolveApproval: (data?: any, forceReject?: boolean, approvalId?: string) => Promise<void>;
    rejectApproval: (err?: string, stay?: boolean, isInternal?: boolean) => Promise<void>;
    requestApproval: (data: any, winProps?: any) => Promise<any>;
    clear: (stay?: boolean) => Promise<void>;
    rejectAllApprovals: () => void;
    unLock: () => void;
    lock: () => void;
    openNotification: (winProps: any, ignoreLock?: boolean, approvalType?: string) => void;
    updateNotificationWinProps: (winProps: Windows.UpdateUpdateInfoType) => void;
    setCurrentRequestDeferFn: (fn: () => void) => void;
    callCurrentRequestDeferFn: () => void | undefined;
    setStatsData: (data?: StatsData) => void;
    getStatsData: () => StatsData | undefined;
    private addLastRejectDapp;
    private clearLastRejectDapp;
    checkNeedDisplayBlockedRequestApproval: () => boolean;
    checkNeedDisplayCancelAllApproval: () => boolean;
    blockedDapp: () => void;
    private getOrigin;
}
declare const _default: NotificationService;
export default _default;
