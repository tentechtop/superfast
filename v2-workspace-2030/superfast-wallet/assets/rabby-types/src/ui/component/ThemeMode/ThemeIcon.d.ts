import React from 'react';
import { ThemeIconType } from '@/constant';
export default function ThemeIcon<T extends ThemeIconType>({ src: ImgSrcOrSvg, className, imgClassName, svgClassName, svgSize, ...props }: (T extends string ? React.ImgHTMLAttributes<HTMLImageElement> : React.SVGProps<SVGSVGElement>) & {
    src: T;
    className?: string;
    imgClassName?: string;
    svgClassName?: string;
    svgSize?: number | string;
}): JSX.Element | null;
