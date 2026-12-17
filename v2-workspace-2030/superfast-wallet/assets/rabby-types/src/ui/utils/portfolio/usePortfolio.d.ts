import { Dayjs } from 'dayjs';
import { DisplayedProject } from './project';
export declare const log: (...args: any) => void;
export declare const usePortfolios: (userAddr: string | undefined, timeAt?: Dayjs, visible?: boolean, isTestnet?: boolean) => {
    netWorth: number | undefined;
    data: DisplayedProject[] | undefined;
    hasValue: boolean | undefined;
    isLoading: boolean | undefined;
    updateData: () => Promise<void>;
};
