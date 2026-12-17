import { ReactNode } from 'react';
import './style.less';
declare const PageHeader: ({ children, canBack, rightSlot, onBack, forceShowBack, fixed, wrapperClassName, invertBack, keepBackLightVersion, className, closeable, onClose, closeCn, }: {
    children: ReactNode;
    canBack?: boolean | undefined;
    rightSlot?: ReactNode;
    onBack?(): void;
    onClose?(): void;
    forceShowBack?: boolean | undefined;
    fixed?: boolean | undefined;
    wrapperClassName?: string | undefined;
    invertBack?: boolean | undefined;
    keepBackLightVersion?: boolean | undefined;
    className?: string | undefined;
    closeable?: boolean | undefined;
    closeCn?: string | undefined;
}) => JSX.Element;
export default PageHeader;
