/// <reference types="react" />
interface User {
    id: string;
    logo_url: string;
    web3_id: string;
    claimed_points: number;
    index: number;
    className?: string;
    showCurrentUser?: boolean;
}
export declare const TopUserItem: (props: User) => JSX.Element;
export {};
