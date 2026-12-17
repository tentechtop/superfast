export declare const useGridPlusStatus: () => {
    content: string;
    onClickConnect: () => Promise<void>;
    status: "CONNECTED" | "DISCONNECTED";
    connectLoading: boolean;
};
