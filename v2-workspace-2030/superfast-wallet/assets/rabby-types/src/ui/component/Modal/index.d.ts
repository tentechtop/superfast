/// <reference types="react" />
import './index.less';
export declare const modalCloseIcon20: JSX.Element;
declare const CustomModal: {
    (props: any): JSX.Element;
    info: ({ className, ...rest }: {
        [x: string]: any;
        className: any;
    }) => {
        destroy: () => void;
        update: (configUpdate: import("antd").ModalFuncProps | ((prevConfig: import("antd").ModalFuncProps) => import("antd").ModalFuncProps)) => void;
    };
};
export default CustomModal;
