/// <reference types="react" />
export declare const useApprovalUtils: () => {
    alias: {
        accountMap: Record<string, {
            address: string;
            alias?: string | undefined;
        }>;
        add: (address: string) => Promise<{
            address: string;
            alias?: string | undefined;
        }[] | undefined>;
        update: (address: string, alias: string) => void;
    };
};
export declare const ApprovalUtilsProvider: ({ children }: {
    children: any;
}) => JSX.Element;
