/// <reference types="react" />
interface Props {
    origin: string;
    logo: string;
    onWhitelist: boolean;
    onBlacklist: boolean;
    visible: boolean;
    onClose(): void;
    onChange({ onWhitelist, onBlacklist, }: {
        onWhitelist: boolean;
        onBlacklist: boolean;
    }): void;
}
declare const UserListDrawer: ({ origin, logo, onWhitelist, onBlacklist, onChange, visible, onClose, }: Props) => JSX.Element;
export default UserListDrawer;
