import { IExtractFromPromise } from '@/ui/utils/type';
export declare const cached: <T extends (...args: any[]) => Promise<any>>(name: string, fn: T, _options?: number | {
    timeout: number;
    maxSize?: number;
}) => {
    fn: (args: Parameters<T>, key: string, force: boolean) => Promise<IExtractFromPromise<ReturnType<T>>>;
    isExpired: (key: string) => boolean;
    forceExpire: (key: string) => void;
};
