/// <reference types="react" />
import { Account } from '@/background/service/preference';
interface SignTypedDataProps {
    method: string;
    data: any[];
    session: {
        origin: string;
        icon: string;
        name: string;
    };
    isGnosis?: boolean;
    isSend?: boolean;
    account?: Account;
    $ctx?: any;
}
declare const SignTypedData: ({ params }: {
    params: SignTypedDataProps;
}) => JSX.Element;
export default SignTypedData;
