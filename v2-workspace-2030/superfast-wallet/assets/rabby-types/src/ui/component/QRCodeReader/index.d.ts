/// <reference types="react" />
import './style.less';
interface QRCodeReaderProps {
    onSuccess(text: string): void;
    onError?(): void;
    width?: number;
    height?: number;
    isUR?: boolean;
    className?: string;
    needAccessRedirect?: boolean;
}
declare const QRCodeReader: ({ onSuccess, onError, width, height, className, needAccessRedirect, }: QRCodeReaderProps) => JSX.Element;
export default QRCodeReader;
