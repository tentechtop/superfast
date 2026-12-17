interface ConnectProps {
    params: {
        data: [
            {
                type: string;
                address: string;
                chainId: number;
            }
        ];
        session: {
            icon: string;
            name: string;
            origin: string;
        };
    };
}
export declare const ImportAddress: ({ params }: ConnectProps) => null;
export {};
