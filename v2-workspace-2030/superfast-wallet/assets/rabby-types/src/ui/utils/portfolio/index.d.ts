export declare const useQueryProjects: (userAddr: string | undefined, withHistory: boolean | undefined, visible: boolean, isTestnet?: boolean) => {
    tokenNetWorth: number;
    portfolioNetWorth: number | undefined;
    grossNetWorth: number;
    refreshPositions: () => void;
    isTokensLoading: boolean | undefined;
    isPortfoliosLoading: boolean | undefined;
    hasTokens: boolean;
    hasPortfolios: boolean | undefined;
    tokens: import("./types").AbstractPortfolioToken[];
    customizeTokens: import("./types").AbstractPortfolioToken[];
    blockedTokens: import("./types").AbstractPortfolioToken[];
    portfolios: import("./project").DisplayedProject[] | undefined;
    walletProject: import("./project").DisplayedProject | undefined;
};
