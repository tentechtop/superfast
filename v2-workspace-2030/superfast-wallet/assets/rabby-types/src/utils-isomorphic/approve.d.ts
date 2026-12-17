import type { Spender, TokenApproval } from '@/background/service/openapi';
import type { ApprovalItem, NFTInfoHost } from '../utils/approval';
import { TokenSpenderPair } from '@/types/permit2';
export type ApprovalSpenderItemToBeRevoked = {
    chainServerId: ApprovalItem['chain'];
    approvalType: ApprovalItem['type'];
    spender: Spender['id'];
    permit2Id?: string;
} & ({
    contractId: NFTInfoHost['contract_id'];
    isApprovedForAll: boolean;
    tokenId?: '';
    abi: 'ERC721' | 'ERC1155' | '';
    nftTokenId: string | null | undefined;
    nftContractName?: string | null | undefined;
} | {
    contractId?: undefined;
    id: TokenApproval['id'] | Spender['id'];
    tokenId?: string | null | undefined;
});
export type RevokeSummary = {
    generalRevokes: ApprovalSpenderItemToBeRevoked[];
    permit2Revokes: {
        [permit2Id: string]: {
            contractId: string;
            permit2Id: string;
            chainServerId: string;
            tokenSpenders: TokenSpenderPair[];
        };
    };
    statics: {
        txCount: number;
        spenderCount: number;
    };
};
export declare function encodePermit2GroupKey(chainServerId: string, permit2ContractId: string): string;
export declare function decodePermit2GroupKey(key: string): {
    chainServerId: string | undefined;
    permit2ContractId: string | undefined;
};
export declare function summarizeRevoke(revokeList: ApprovalSpenderItemToBeRevoked[]): {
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
            tokenSpenders: TokenSpenderPair[];
        };
    };
};
