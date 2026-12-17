/// <reference types="react" />
import { Account } from 'background/service/preference';
interface SignTxProps<TData extends any[] = any[]> {
    params: {
        session: {
            origin: string;
            icon: string;
            name: string;
        };
        data: TData;
        isGnosis?: boolean;
        account?: Account;
        $ctx?: any;
    };
    origin?: string;
}
export declare const SignTestnetTx: ({ params, origin }: SignTxProps) => JSX.Element | null;
export {};
