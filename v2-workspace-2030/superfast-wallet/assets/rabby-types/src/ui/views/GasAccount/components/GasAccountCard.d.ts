/// <reference types="react" />
import openapi from '@/background/service/openapi';
interface Props {
    isLogin?: boolean;
    isLoading?: boolean;
    onLoginPress?(): void;
    onDepositPress?(): void;
    onWithdrawPress?(): void;
    gasAccountInfo?: NonNullable<Awaited<ReturnType<typeof openapi.getGasAccountInfo>>>['account'];
}
export declare const GasAccountCard: ({ isLogin, isLoading, onLoginPress, onDepositPress, onWithdrawPress, gasAccountInfo, }: Props) => JSX.Element;
export {};
