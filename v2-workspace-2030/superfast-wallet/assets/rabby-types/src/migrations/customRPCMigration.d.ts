import { RPCServiceStore } from 'background/service/rpc';
interface PrevStore {
    customRPC: Record<string, string>;
}
declare const _default: {
    version: number;
    migrator(data: {
        rpc: PrevStore | undefined;
    }): Promise<{
        rpc: PrevStore | undefined;
    } | {
        rpc: RPCServiceStore;
    } | undefined>;
};
export default _default;
