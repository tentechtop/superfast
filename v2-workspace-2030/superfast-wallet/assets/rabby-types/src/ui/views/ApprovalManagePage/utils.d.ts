import { ApprovalItem, AssetApprovalSpender, ContractApprovalItem } from '@/utils/approval';
import { ApprovalSpenderItemToBeRevoked } from '@/utils-isomorphic/approve';
import { SorterResult } from 'antd/lib/table/interface';
import { NFTApproval, NFTApprovalContract, Spender } from '@rabby-wallet/rabby-api/dist/types';
import { Chain } from '@debank/common';
export declare function formatTimeFromNow(time?: Date | number): string;
export declare function isRiskyContract(contract: ContractApprovalItem): boolean;
export declare function checkCompareContractItem(a: ContractApprovalItem, b: ContractApprovalItem, sortedInfo: SorterResult<ContractApprovalItem>, columnKey: string): {
    comparison: number;
    shouldEarlyReturn: boolean;
    keepRiskFirstReturnValue: number;
};
export declare function encodeRevokeItemIndex(approval: ApprovalItem): string;
export declare function getFirstSpender(spenderHost: ApprovalItem['list'][number]): Spender | undefined;
export declare const findIndexRevokeList: <T extends NFTApproval | NFTApprovalContract | import("@/utils/approval").TokenApprovalIndexedBySpender | import("@/utils/approval").SpenderInTokenApproval | import("@/utils/approval").SpenderInNFTApproval = NFTApproval | NFTApprovalContract | import("@/utils/approval").TokenApprovalIndexedBySpender | import("@/utils/approval").SpenderInTokenApproval | import("@/utils/approval").SpenderInNFTApproval>(list: ApprovalSpenderItemToBeRevoked[], input: {
    spenderHost: T;
} & ({
    item: ContractApprovalItem;
    itemIsContractApproval?: true | undefined;
} | {
    item: Exclude<ApprovalItem, ContractApprovalItem>;
    assetApprovalSpender?: AssetApprovalSpender | undefined;
})) => number;
export declare function isSameRevokeItem(src: ApprovalSpenderItemToBeRevoked, target: ApprovalSpenderItemToBeRevoked): boolean | undefined;
export declare function encodeRevokeItem(item: ApprovalSpenderItemToBeRevoked): string;
export declare function decodeRevokeItem(key: string): ApprovalSpenderItemToBeRevoked;
export declare const toRevokeItem: <T extends ApprovalItem>(item: T, spenderHost: T["list"][number], assetApprovalSpenderOrIsContractItem?: AssetApprovalSpender | true) => ApprovalSpenderItemToBeRevoked | undefined;
export declare function getFinalRiskInfo(contract: ContractApprovalItem): {
    isServerRisk: boolean;
    isDanger: boolean;
    isWarning: boolean;
};
export declare function openScanLinkFromChainItem(scanLink: Chain['scanLink'] | null | undefined, address: string, needClose?: boolean): void;
export declare function openNFTLinkFromChainItem(chainOrScanLink: Chain | Chain['scanLink'] | null | undefined, address: string, needClose?: boolean): void;
export declare function maybeNFTLikeItem(contractListItem: ContractApprovalItem['list'][number]): contractListItem is NFTApproval | NFTApprovalContract;
export declare function dedupeSelectedRows(selectedRows?: ApprovalSpenderItemToBeRevoked[]): ApprovalSpenderItemToBeRevoked[];
export type TableSelectResult = {
    isSelectedAll: boolean;
    isIndeterminate: boolean;
};
export declare function isSelectedAllContract(contractApprovals: ContractApprovalItem[], selectedRows: ApprovalSpenderItemToBeRevoked[]): TableSelectResult;
export declare function isSelectedAllAssetApprovals(spenders: AssetApprovalSpender[], selectedRows: ApprovalSpenderItemToBeRevoked[]): TableSelectResult;
