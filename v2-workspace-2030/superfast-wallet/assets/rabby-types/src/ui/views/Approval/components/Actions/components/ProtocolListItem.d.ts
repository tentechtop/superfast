import React from 'react';
export interface Props {
    protocol: {
        name: string;
        logo_url: string;
    } | null;
}
export declare const ProtocolListItem: React.FC<Props>;
