/// <reference types="react" />
interface ConnectProps {
    params: {
        session: {
            icon: string;
            origin: string;
            name: string;
        };
    };
}
declare const GetEncryptionPublicKey: ({ params }: ConnectProps) => JSX.Element;
export default GetEncryptionPublicKey;
