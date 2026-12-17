export type BridgePayload = {
    rpcId: string
    method: string
    params: any[]
}

type LooseErrorObj = {
    code?: string;
    message?: string;
    stack?: string;
}
export async function runAndCatchErr<T = any>(proc: Function, mark?: string): Promise<{
    result: T | null
    error?: LooseErrorObj
}> {
    try {
        const result = await proc();
        // console.debug('[debug] runAndCatchErr:: result', result);

        return {
            result: result
        };
    } catch (err) {
        return {
            result: null,
            error: {
                code: (err as any).code,
                message: /password|mnemonic|privatekey|boot|unlock|export|import/i.test(mark || '')
                  ? 'Wallet operation failed. Check the input and unlock state.'
                  : err.message,
            }
        };
    }
}
