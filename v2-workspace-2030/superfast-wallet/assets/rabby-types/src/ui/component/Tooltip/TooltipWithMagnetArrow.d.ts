import { TooltipProps } from 'antd';
import React from 'react';
/**
 * FIXME: the bug is fixed in antd 5.x, so we can remove this component after upgrade
 * see https://ant.design/docs/blog/tooltip-align
 *
 * Tooltip with magnet arrow
 *
 * 0. **trigger element's parent should have `position: relative`**
 * 1. auto align tooltip arrow to the middle of the trigger element
 * 2. attach tooltip to the trigger element's parent
 * 3. only support bottom or top placement
 *
 * New feature:
 * - viewportOffset: [top, right, bottom, left], offset of the tooltip to the viewport
 * - inApproval: if in approval page, the tooltip will have a viewportOffset of [0, -16, 0, 16]
 */
export declare const TooltipWithMagnetArrow: React.ForwardRefExoticComponent<(TooltipProps & {
    viewportOffset?: [number, number, number, number] | undefined;
    inApproval?: boolean | undefined;
}) & React.RefAttributes<any>>;
