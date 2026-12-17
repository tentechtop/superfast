import { Chain } from 'background/service/openapi';
declare const _default: ({ address, chain, onWhitelist, onBlacklist, onChange, }: {
    address: string;
    chain?: Chain | undefined;
    onWhitelist: boolean;
    onBlacklist: boolean;
    onChange({ onWhitelist, onBlacklist, }: {
        onWhitelist: boolean;
        onBlacklist: boolean;
    }): void;
}) => void;
export default _default;
