export declare const useRabbyPoints: () => {
    campaignIsEnded: boolean | undefined;
    campaignIsEndedLoading: boolean;
    signature: string | undefined;
    signatureLoading: boolean;
    snapshot: {
        id: string;
        wallet_balance_reward: number;
        active_stats_reward: number;
        extra_bouns: number;
        claimed: boolean;
        snapshot_at: number;
        claimed_points: number;
    } | undefined;
    snapshotLoading: boolean;
    userPointsDetail: {
        id: string;
        invite_code?: string | undefined;
        logo_url: string;
        logo_thumbnail_url: string;
        web3_id: string;
        claimed_points: number;
        total_claimed_points: number;
    } | undefined;
    userLoading: boolean;
    topUsers: {
        id: string;
        logo_url: string;
        logo_thumbnail_url: string;
        web3_id: string;
        claimed_points: number;
    }[] | undefined;
    topUsersLoading: boolean;
    activities: {
        id: number;
        title: string;
        description: string;
        start_at: number;
        end_at: number;
        claimable_points: number;
    }[] | undefined;
    activitiesLoading: boolean;
    refreshUserPoints: () => void;
    refreshActivities: () => void;
    refreshTopUsers: () => void;
};
export declare const useRabbyPointsInvitedCodeCheck: (invitedCode?: string) => {
    codeStatus: {
        invite_code_exist: boolean;
    } | undefined;
    codeLoading: boolean;
};
