import { Token as CustomizedToken } from '@/background/service/preference';
import { AbstractPortfolioToken } from '@/ui/utils/portfolio/types';
export declare const useCustomizedToken: () => {
    add: (token: CustomizedToken) => Promise<void>;
    remove: (token: CustomizedToken) => Promise<void>;
    tokens: AbstractPortfolioToken[] | undefined;
};
