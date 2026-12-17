import React from 'react';
import { ModalProps } from 'antd';
import { ContractApprovalItem, AssetApprovalSpender } from '@/utils/approval';
import { HandleClickTableRow } from './Table';
export declare function ModalInspectContract({ approvalContract, ...modalProps }: React.PropsWithoutRef<ModalProps & {
    approvalContract?: ContractApprovalItem | null;
}>): JSX.Element | null;
export declare function ModalInspectSpender({ spender, ...modalProps }: React.PropsWithoutRef<ModalProps & {
    spender?: AssetApprovalSpender | null;
}>): JSX.Element | null;
export declare function useInspectRowItem<T extends ContractApprovalItem | AssetApprovalSpender>(origOnClickRow?: HandleClickTableRow<T>): {
    onClickRowInspection: HandleClickTableRow<T>;
};
