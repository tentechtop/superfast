/// <reference types="react" />
import { ConnectedSite } from 'background/service/permission';
import './style.less';
declare const _default: ({ gnosisPendingCount, onChange, connectionAnimation, showDrawer, hideAllList, isGnosis, setDashboardReload, }: {
    onChange(site: ConnectedSite | null | undefined): void;
    showChain?: boolean | undefined;
    connectionAnimation?: string | undefined;
    showDrawer?: boolean | undefined;
    hideAllList?(): void;
    isGnosis: boolean;
    higherBottom: boolean;
    pendingTxCount?: number | undefined;
    gnosisPendingCount?: number | undefined;
    setDashboardReload(): void;
}) => JSX.Element;
export default _default;
