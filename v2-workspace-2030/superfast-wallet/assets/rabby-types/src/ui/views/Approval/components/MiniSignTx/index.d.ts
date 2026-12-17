/// <reference types="react" />
import { Tx } from '@rabby-wallet/rabby-api/dist/types';
import { DrawerProps } from 'antd';
import { BatchSignTxTaskType } from './useBatchSignTxTask';
export declare const MiniSignTx: ({ txs, onReject, onResolve, onStatusChange, ga, getContainer, }: {
    txs: Tx[];
    onReject?: (() => void) | undefined;
    onResolve?: (() => void) | undefined;
    onStatusChange?: ((status: BatchSignTxTaskType['status']) => void) | undefined;
    ga?: Record<string, any> | undefined;
    getContainer?: DrawerProps['getContainer'];
}) => JSX.Element;
export declare const MiniApproval: ({ txs, visible, onClose, onResolve, onReject, ga, getContainer, }: {
    txs?: Tx[] | undefined;
    visible?: boolean | undefined;
    onClose?: (() => void) | undefined;
    onReject?: (() => void) | undefined;
    onResolve?: (() => void) | undefined;
    ga?: Record<string, any> | undefined;
    getContainer?: DrawerProps['getContainer'];
}) => JSX.Element;
