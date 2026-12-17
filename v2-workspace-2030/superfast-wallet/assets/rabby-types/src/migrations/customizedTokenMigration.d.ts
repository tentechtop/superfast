import { Token } from '@/background/service/preference';
declare const _default: {
    version: number;
    migrator(data: {
        preference: {
            addedToken: Record<string, string[]>;
        };
    }): Promise<{
        preference: {
            customizedToken: Token[];
            addedToken: Record<string, string[]>;
        };
    } | undefined>;
};
export default _default;
