/// <reference types="react" />
interface ClaimItemProps {
    id: number;
    title: string;
    description: string;
    start_at: number;
    end_at: number;
    claimable_points: number;
    onClaim: (id: number, points: number) => void;
    claimable?: boolean;
    claimLoading?: boolean;
}
export declare const ClaimItem: (props: ClaimItemProps) => JSX.Element;
export declare const ClaimItemLoading: () => JSX.Element;
export declare const ClaimLoading: () => JSX.Element;
export {};
