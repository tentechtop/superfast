declare const createSubscription: (origin: string) => {
    events: any;
    methods: {
        eth_subscribe: (req: any) => Promise<any>;
        eth_unsubscribe: (req: any) => Promise<any>;
    };
    destroy: () => void;
};
export default createSubscription;
