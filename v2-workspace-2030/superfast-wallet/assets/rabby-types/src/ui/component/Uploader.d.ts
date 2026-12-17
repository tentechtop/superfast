import React from 'react';
interface UploaderProps {
    onChange({ file, fileList }: {
        file: File;
        fileList: FileList;
    }): void;
    accept?: string;
    className?: string;
    children?: React.ReactNode;
}
declare const Uploader: ({ onChange, accept, className }: UploaderProps) => JSX.Element;
export default Uploader;
