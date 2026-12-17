import { runtimeSchema } from './generated/runtime';
import type { RuntimeStatus } from './generated/runtime';

type Schema = {
  type: string;
  const?: unknown;
  required?: readonly string[];
  properties?: Readonly<Record<string, Schema>>;
  additionalProperties?: boolean;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
};

// This deliberately supports only the subset used by the generated runtime contract.
// Adding a schema keyword requires extending validation, not silently ignoring it.
function validate(value: unknown, schema: Schema, path: string): void {
  if (Object.hasOwn(schema, 'const') && value !== schema.const)
    throw new Error(`${path}: constant mismatch`);
  switch (schema.type) {
    case 'object': {
      if (value === null || typeof value !== 'object' || Array.isArray(value))
        throw new Error(`${path}: expected object`);
      const object = value as Record<string, unknown>;
      const properties = schema.properties ?? {};
      for (const key of schema.required ?? [])
        if (!Object.hasOwn(object, key)) throw new Error(`${path}.${key}: missing`);
      for (const [key, item] of Object.entries(object)) {
        const child = properties[key];
        if (!child) throw new Error(`${path}.${key}: unknown field`);
        validate(item, child, `${path}.${key}`);
      }
      return;
    }
    case 'string':
      if (
        typeof value !== 'string' ||
        (schema.minLength !== undefined && value.length < schema.minLength) ||
        (schema.maxLength !== undefined && value.length > schema.maxLength) ||
        (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value))
      )
        throw new Error(`${path}: invalid string`);
      if (
        schema.format === 'date-time' &&
        (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/.test(value) ||
          !Number.isFinite(Date.parse(value)))
      )
        throw new Error(`${path}: invalid timestamp`);
      return;
    case 'integer':
      if (
        typeof value !== 'number' ||
        !Number.isSafeInteger(value) ||
        (schema.minimum !== undefined && value < schema.minimum) ||
        (schema.maximum !== undefined && value > schema.maximum)
      )
        throw new Error(`${path}: invalid integer`);
      return;
    case 'boolean':
      if (typeof value !== 'boolean') throw new Error(`${path}: expected boolean`);
      return;
    case 'null':
      if (value !== null) throw new Error(`${path}: expected null`);
      return;
    default:
      throw new Error(`${path}: unsupported schema type`);
  }
}

export function parseRuntimeStatus(value: unknown): RuntimeStatus {
  validate(value, runtimeSchema, 'runtime');
  return value as RuntimeStatus;
}
