/// <reference types="react" />
import { Account } from 'background/service/preference';
interface SignTextProps {
    data: string[];
    session: {
        origin: string;
        icon: string;
        name: string;
    };
    isGnosis?: boolean;
    account?: Account;
    method?: string;
    $ctx?: any;
}
declare const SignText: ({ params }: {
    params: SignTextProps;
}) => JSX.Element;
export default SignText;
