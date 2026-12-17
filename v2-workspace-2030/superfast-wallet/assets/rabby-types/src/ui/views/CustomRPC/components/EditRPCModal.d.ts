/// <reference types="react" />
import { CHAINS_ENUM } from 'consts';
import { RPCItem } from '@/background/service/rpc';
declare const EditRPCModal: ({ chain, rpcInfo, visible, onCancel, onConfirm, }: {
    chain: CHAINS_ENUM;
    rpcInfo: {
        id: CHAINS_ENUM;
        rpc: RPCItem;
    } | null;
    visible: boolean;
    onCancel(): void;
    onConfirm(url: string): void;
}) => JSX.Element;
export default EditRPCModal;
