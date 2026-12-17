import React from 'react';
import './confirmPopup.less';
export declare const useRepeatImportConfirm: () => {
    show: ({ address, type }: {
        address: string;
        type: string;
    }) => Promise<void>;
    contextHolder: React.ReactElement<any, string | React.JSXElementConstructor<any>>;
};
