import React from 'react';
import { VariableSizeGrid } from 'react-window';
import { ApprovalSpenderItemToBeRevoked } from '@/utils-isomorphic/approve';
import { ApprovalItem, AssetApprovalSpender, ContractApprovalItem, NftApprovalItem, TokenApprovalItem } from '@/utils/approval';
import { HandleClickTableRow } from './components/Table';
import { CHAINS_ENUM } from '@debank/common';
export declare function useTableScrollableHeight({ isShowTestnet }: {
    isShowTestnet?: boolean | undefined;
}): {
    yValue: number;
};
declare const FILTER_TYPES: {
    readonly contract: "By Contracts";
    readonly assets: "By Assets";
};
export declare function useApprovalsPage(options?: {
    isTestnet?: boolean;
    chain?: CHAINS_ENUM;
}): {
    isLoading: boolean;
    loadApprovals: () => Promise<(Record<string, ContractApprovalItem> | Record<string, TokenApprovalItem> | Record<string, NftApprovalItem>)[]>;
    searchKw: string;
    debouncedSearchKw: string;
    setSearchKw: React.Dispatch<React.SetStateAction<string>>;
    filterType: "assets" | "contract";
    setFilterType: React.Dispatch<React.SetStateAction<"assets" | "contract">>;
    vGridRefContracts: React.RefObject<VariableSizeGrid<any>>;
    vGridRefAsset: React.RefObject<VariableSizeGrid<any>>;
    account: import("../../../background/service/preference").Account | null;
    contractEmptyStatus: false | "none" | "no-matched";
    displaySortedContractList: ContractApprovalItem[];
    assetEmptyStatus: false | "none" | "no-matched";
    displaySortedAssetsList: (import("@/utils/approval").SpenderInTokenApproval | import("@/utils/approval").SpenderInNFTApproval)[];
};
export type IHandleChangeSelectedSpenders<T extends ApprovalItem> = (ctx: {
    approvalItem: T;
    selectedRevokeItems: ApprovalSpenderItemToBeRevoked[];
}) => any;
export declare function useSelectSpendersToRevoke({ filterType, displaySortedContractList, displaySortedAssetsList, }: {
    filterType: keyof typeof FILTER_TYPES;
    displaySortedContractList: ContractApprovalItem[];
    displaySortedAssetsList: AssetApprovalSpender[];
}): {
    handleClickAssetRow: HandleClickTableRow<AssetApprovalSpender>;
    contractRevokeMap: Record<string, ApprovalSpenderItemToBeRevoked[]>;
    contractRevokeList: ApprovalSpenderItemToBeRevoked[];
    contractSelectResult: import("./utils").TableSelectResult;
    assetRevokeList: ApprovalSpenderItemToBeRevoked[];
    assetSelectResult: import("./utils").TableSelectResult;
    revokeSummary: {
        statics: {
            txCount: number;
            spenderCount: number;
        };
        generalRevokes: ApprovalSpenderItemToBeRevoked[];
        permit2Revokes: {
            [permit2Id: string]: {
                contractId: string;
                permit2Id: string;
                chainServerId: string;
                tokenSpenders: import("../../../types/permit2").TokenSpenderPair[];
            };
        };
        currentRevokeList: ApprovalSpenderItemToBeRevoked[];
    };
    clearRevoke: () => void;
    patchContractRevokeMap: (key: string, list: ApprovalSpenderItemToBeRevoked[]) => void;
    onChangeSelectedContractSpenders: IHandleChangeSelectedSpenders<ContractApprovalItem>;
    toggleAllAssetRevoke: (list: AssetApprovalSpender[]) => void;
    toggleAllContractRevoke: (list: ContractApprovalItem[]) => void;
};
export {};
