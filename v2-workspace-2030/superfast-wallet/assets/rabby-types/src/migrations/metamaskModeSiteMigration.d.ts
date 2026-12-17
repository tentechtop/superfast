import { PermissionStore } from 'background/service/permission';
declare const _default: {
    version: number;
    migrator(data: {
        permission: PermissionStore | undefined;
    }): Promise<{
        permission: PermissionStore | undefined;
    } | undefined>;
};
export default _default;
