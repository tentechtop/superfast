/// <reference types="react" />
import { TestnetChainBase } from '@/background/service/customTestnet';
import { FormInstance } from 'antd';
export declare const CustomTestnetForm: ({ form, isEdit, disabled, idDisabled, onFieldsChange, }: {
    form: FormInstance<TestnetChainBase>;
    isEdit?: boolean | undefined;
    disabled?: boolean | undefined;
    idDisabled?: boolean | undefined;
    onFieldsChange?(changedFields: any, allFields: any): void;
}) => JSX.Element;
