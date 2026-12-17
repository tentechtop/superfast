/// <reference types="react" />
import { AbstractPortfolio } from 'ui/utils/portfolio/types';
declare const PortfolioHeader: ({ data, name, showDescription, showHistory, }: {
    data: AbstractPortfolio;
    name: string;
    showDescription?: boolean | undefined;
    showHistory?: boolean | undefined;
}) => JSX.Element;
export default PortfolioHeader;
