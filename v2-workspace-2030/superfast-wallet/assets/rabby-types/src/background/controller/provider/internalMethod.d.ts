declare const _default: {
    tabCheckin: ({ data: { params: { name, icon }, }, session, origin, }: {
        data: {
            params: {
                name: any;
                icon: any;
            };
        };
        session: any;
        origin: any;
    }) => void;
    getProviderState: (req: any) => Promise<{
        chainId: string;
        isUnlocked: boolean;
        accounts: string[];
        networkVersion: string;
    }>;
    providerOverwrite: ({ data: { params: [val], }, }: {
        data: {
            params: [any];
        };
    }) => boolean;
    hasOtherProvider: () => boolean;
    isDefaultWallet: ({ origin }: {
        origin: any;
    }) => boolean;
    'rabby:getProvider': ({ origin }: {
        origin: string;
    }) => string | undefined;
    'rabby:resetProvider': ({ origin }: {
        origin: string;
    }) => void;
};
export default _default;
