declare const _default: {
    version: number;
    migrator(data: {
        preference: {
            addedToken: Record<string, string[]>;
        };
    }, _mockData?: any): Promise<{
        preference: {
            addedToken: Record<string, string[]>;
        };
    } | undefined>;
};
export default _default;
