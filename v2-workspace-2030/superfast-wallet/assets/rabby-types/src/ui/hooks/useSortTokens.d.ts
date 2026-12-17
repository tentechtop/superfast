import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import { AbstractPortfolioToken } from '../utils/portfolio/types';
declare const useSortToken: <T extends TokenItem | AbstractPortfolioToken>(list?: T[] | undefined) => T[];
export default useSortToken;
