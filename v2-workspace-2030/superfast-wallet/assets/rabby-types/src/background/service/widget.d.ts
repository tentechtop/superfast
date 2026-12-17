export interface WidgetItem {
    name: string;
    image: string;
    description: string;
    version: string;
    include: string[];
    disabled?: boolean;
}
interface WidgetServiceStore {
    enableWidgets: string[];
}
declare class WidgetService {
    widgets: WidgetItem[];
    store: WidgetServiceStore;
    init: () => Promise<void>;
    getWidgets: () => {
        disabled: boolean;
        name: string;
        image: string;
        description: string;
        version: string;
        include: string[];
    }[];
    disableWidget: (name: string) => void;
    enableWidget: (name: string) => void;
    isWidgetDisabled: (name: string) => boolean;
}
declare const _default: WidgetService;
export default _default;
