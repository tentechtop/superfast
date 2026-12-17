/// <reference types="react" />
export declare const ClaimRabbyPointsModal: (props: {
    visible: boolean;
    onCancel: () => void;
} & ClaimPointsProps) => JSX.Element;
interface ClaimPointsProps {
    web3Id?: string;
    logo?: string;
    onClaimed?: (code?: string) => void;
    snapshot?: {
        id: string;
        wallet_balance_reward: number;
        active_stats_reward: number;
        extra_bouns: number;
        claimed: boolean;
        snapshot_at: number;
    };
    snapshotLoading?: boolean;
    userInvitedCode?: string;
}
export {};
