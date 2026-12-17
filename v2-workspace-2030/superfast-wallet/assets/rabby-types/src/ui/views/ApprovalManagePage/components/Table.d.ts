import React from 'react';
import type { TableProps } from 'antd';
import type { ColumnGroupType, ColumnType } from 'antd/lib/table';
import { VariableSizeGrid as VGrid } from 'react-window';
import { SorterResult } from 'antd/lib/table/interface';
type IVGridItemDataType<RecordType> = {
    columns: (ColumnGroupType<RecordType> | ColumnType<RecordType>)[];
    rowList: readonly RecordType[];
    sortingKey?: SorterResult<RecordType>['columnKey'];
    hoveredRowIndex?: number | null;
    onClickRow?: HandleClickTableRow<RecordType>;
    onMouseEnterCell?: (ctx: IVGridContextualPayload<RecordType> & {
        event: React.MouseEvent<HTMLDivElement>;
    }) => void;
    getCellClassName?: (ctx: IVGridContextualPayload<RecordType>) => string | undefined;
};
export type IVGridContextualPayload<RecordType> = {
    columnIndex: number;
    rowIndex: number;
    record: RecordType;
};
export type HandleClickTableRow<T> = (ctx: {
    event: React.MouseEvent;
    record: T;
    rowIndex: number;
    columnIndex: number;
    columnKey: ColumnType<T>['key'];
}) => any;
export declare function VirtualTable<RecordType extends object>({ markHoverRow, vGridRef, onClickRow, getRowHeight, getTotalHeight, getCellKey, getCellClassName, showScrollbar, emptyText, sortedInfo, overlayClassName, ...props }: TableProps<RecordType> & {
    markHoverRow?: boolean;
    vGridRef?: React.RefObject<VGrid>;
    onClickRow?: HandleClickTableRow<RecordType>;
    getTotalHeight?: (rows: readonly RecordType[]) => number;
    getRowHeight?: (row: RecordType, idx: number, rows: readonly RecordType[]) => number | void;
    getCellKey?: (params: IVGridContextualPayload<RecordType>) => string | number;
    getCellClassName?: IVGridItemDataType<RecordType>['getCellClassName'];
    showScrollbar?: boolean;
    emptyText?: string;
    sortedInfo?: SorterResult<RecordType>;
    overlayClassName?: string;
}): JSX.Element;
export {};
