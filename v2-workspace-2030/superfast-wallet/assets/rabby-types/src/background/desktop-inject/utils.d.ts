export type BridgePayload = {
    rpcId: string;
    method: string;
    params: any[];
};
type LooseErrorObj = {
    code?: string;
    message?: string;
    stack?: string;
};
export declare function runAndCatchErr<T = any>(proc: Function, mark?: string): Promise<{
    result: T | null;
    error?: LooseErrorObj;
}>;
export {};
