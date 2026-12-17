export declare namespace IGAEventSource {
    type ISendToken = 'dashboard' | 'contact' | 'tokendetail';
    type ISendNFT = 'nftdetail';
    type IReceive = 'dashboard' | 'tokendetail';
}
export declare function filterRbiSource(_case: 'sendToken' | 'sendNFT' | 'Receive', rbisource: string): "dashboard" | "contact" | "tokendetail" | "nftdetail" | null;
/**
 * @description parse `rbisource` field from location params
 * or react-router-dom's location state
 */
export declare function useRbiSource(): any;
