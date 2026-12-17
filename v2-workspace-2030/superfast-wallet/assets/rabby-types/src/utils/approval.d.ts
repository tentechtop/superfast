import BigNumber from 'bignumber.js';
import { NFTApproval, NFTApprovalContract, Spender, TokenApproval } from '@/background/service/openapi';
export type ApprovalItem = ContractApprovalItem | TokenApprovalItem | NftApprovalItem;
export type NFTInfoHost = NFTApproval | /* nft (token) */ NFTApprovalContract;
export type AssetApprovalItem = TokenApprovalItem | NftApprovalItem;
export type AssetApprovalSpender = TokenApprovalItem['list'][number] | NftApprovalItem['list'][number];
export type TokenApprovalIndexedBySpender = TokenApproval & {
    readonly $indexderSpender?: SpenderInTokenApproval;
    readonly $self?: TokenApproval;
};
type ContractFor = 'nft' | 'nft-contract' | 'token';
type GetContractTypeByContractFor<T extends ContractFor> = T extends 'nft' ? NFTApproval : T extends 'nft-contract' ? NFTApprovalContract : T extends 'token' ? TokenApprovalIndexedBySpender : unknown;
export type ContractApprovalItem<T extends ContractFor = ContractFor> = {
    name: string;
    logo_url: string;
    risk_level: string;
    risk_alert?: string;
    id: string;
    type: 'contract';
    contractFor: T;
    list: GetContractTypeByContractFor<T>[];
    chain: string;
    $riskAboutValues: ComputedRiskAboutValues;
    $contractRiskEvaluation: ComputedRiskEvaluation;
};
export type SpenderInTokenApproval = Spender & {
    readonly $assetParent?: TokenApprovalItem;
    readonly $assetToken?: TokenApproval;
    readonly $assetContract?: ContractApprovalItem;
};
export type TokenApprovalItem = {
    name: string;
    logo_url: string;
    risk_level: string;
    risk_alert?: string;
    id: string;
    type: 'token';
    balance: number;
    list: SpenderInTokenApproval[];
    chain: string;
    $riskAboutValues: ComputedRiskAboutValues;
};
export type SpenderInNFTApproval = Spender & {
    readonly $assetParent?: NftApprovalItem;
    readonly $assetToken?: NFTApproval | NFTApprovalContract;
    readonly $assetContract?: ContractApprovalItem;
};
export type NftApprovalItem = {
    nftContract?: NFTApprovalContract;
    nftToken?: NFTApproval;
} & {
    name: string;
    logo_url: string;
    risk_level: string;
    risk_alert?: string;
    id: string;
    type: 'nft';
    amount: string;
    list: SpenderInNFTApproval[];
    chain: string;
    $riskAboutValues: ComputedRiskAboutValues;
};
export type ComputedRiskAboutValues = {
    /** @deprecated */
    risk_exposure_usd_value: number;
    risk_spend_usd_value: number;
    approve_user_count: number;
    revoke_user_count: number;
    last_approve_at: number;
};
export type ApprovalRiskLevel = 'safe' | 'warning' | 'danger';
export declare const RiskNumMap: {
    readonly unknown: 0;
    readonly safe: 1;
    readonly warning: 10;
    readonly danger: 100;
};
type RiskLevelScore = typeof RiskNumMap[ApprovalRiskLevel];
export type ComputedRiskEvaluation = {
    serverRiskScore: RiskLevelScore;
    clientMaxRiskScore: RiskLevelScore;
    clientTotalRiskScore: number;
    extra: {
        serverRiskLevel: ApprovalRiskLevel;
        clientSpendLevel: ApprovalRiskLevel;
        clientSpendScore: RiskLevelScore;
        clientApprovalLevel: ApprovalRiskLevel;
        clientApprovalScore: RiskLevelScore;
    };
};
export declare function isContractType(contract: ContractApprovalItem, type: 'nft'): contract is ContractApprovalItem<'nft'>;
export declare function isContractType(contract: ContractApprovalItem, type: 'nft-contract'): contract is ContractApprovalItem<'nft-contract'>;
export declare function isContractType(contract: ContractApprovalItem, type: 'token'): contract is ContractApprovalItem<'token'>;
export declare function makeComputedRiskAboutValues(contractFor: ContractFor, spender?: Spender): ComputedRiskAboutValues;
export declare function getContractRiskEvaluation(risk_level: ApprovalRiskLevel | string, riskValues: ComputedRiskAboutValues): ComputedRiskEvaluation;
/**
 * @description compare contract approval item by risk score,
 * it's supposed to make descending order
 *
 * if a's risk score greater than b's, return 1
 * if a's risk score less than b's, return -1
 * if a's risk score equal to b's, return 0
 *
 * @param a
 * @param b
 */
export declare function compareContractApprovalItemByRiskLevel(a: ContractApprovalItem, b: ContractApprovalItem): 1 | 0 | -1;
export declare function markContractTokenSpender(orig: TokenApproval, spender: Spender): TokenApprovalIndexedBySpender;
export declare function markParentForAssetItemSpender(spender: Spender, parent: AssetApprovalItem, assetContract: ContractApprovalItem, assetToken: TokenApproval | NFTApproval | NFTApprovalContract): Spender;
/**
 * @debug test account 0x364acfceaf895aa369170f2b2237695e342e15aa
 */
export declare function getSpenderApprovalAmount(spender: AssetApprovalSpender): {
    nftOrderScore: number;
    spender: AssetApprovalSpender;
    displayAmountText: string;
    displayBalanceText: string;
    balanceNumText: string | number;
    balanceUnitText: string;
    bigValue: BigNumber;
    isCollectionHasNFTs: boolean;
    isUnlimited: boolean;
};
/**
 * @description compare contract approval item by approved amount,
 * it's supposed to make descending order
 *
 * if a's risk score greater than b's, return 1
 * if a's risk score less than b's, return -1
 * if a's risk score equal to b's, return 0
 *
 * @param a
 * @param b
 */
export declare function compareAssetSpenderByAmount(a: AssetApprovalSpender, b: AssetApprovalSpender): 1 | -1;
/**
 * @description compare contract approval item by its type,
 * it's supposed to make descending order
 *
 * if a's risk score greater than b's, return 1
 * if a's risk score less than b's, return -1
 * if a's risk score equal to b's, return 0
 *
 * @param a
 * @param b
 */
export declare function compareAssetSpenderByType(a: AssetApprovalSpender, b: AssetApprovalSpender): 1 | 0 | -1;
export {};
