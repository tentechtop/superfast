// Generated from contracts/runtime.v1.schema.json. DO NOT EDIT.
export interface RuntimeStatusProcess {
  pid: number;
  startedAt: string;
  uptimeMs: string;
  os: string;
  arch: string;
}

export interface RuntimeStatusCapabilities {
  ledger: false;
  consensus: false;
  transactions: false;
  admin: false;
}

export interface RuntimeStatus {
  apiVersion: "superfast.runtime.v1";
  softwareVersion: string;
  instanceId: string;
  process: RuntimeStatusProcess;
  chain: null;
  capabilities: RuntimeStatusCapabilities;
}

export const runtimeSchema = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "RuntimeStatus",
  "description": "Local runtime diagnostics only. No initialized chain or management authority.",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "apiVersion",
    "softwareVersion",
    "instanceId",
    "process",
    "chain",
    "capabilities"
  ],
  "properties": {
    "apiVersion": {
      "type": "string",
      "const": "superfast.runtime.v1"
    },
    "softwareVersion": {
      "type": "string",
      "maxLength": 64,
      "minLength": 1
    },
    "instanceId": {
      "type": "string",
      "pattern": "^[0-9a-f]{64}$"
    },
    "process": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "pid",
        "startedAt",
        "uptimeMs",
        "os",
        "arch"
      ],
      "properties": {
        "pid": {
          "type": "integer",
          "minimum": 1,
          "maximum": 2147483647
        },
        "startedAt": {
          "type": "string",
          "format": "date-time"
        },
        "uptimeMs": {
          "type": "string",
          "pattern": "^(0|[1-9][0-9]*)$",
          "maxLength": 20
        },
        "os": {
          "type": "string",
          "minLength": 1,
          "maxLength": 32
        },
        "arch": {
          "type": "string",
          "minLength": 1,
          "maxLength": 32
        }
      }
    },
    "chain": {
      "type": "null"
    },
    "capabilities": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "ledger",
        "consensus",
        "transactions",
        "admin"
      ],
      "properties": {
        "ledger": {
          "type": "boolean",
          "const": false
        },
        "consensus": {
          "type": "boolean",
          "const": false
        },
        "transactions": {
          "type": "boolean",
          "const": false
        },
        "admin": {
          "type": "boolean",
          "const": false
        }
      }
    }
  }
} as const;
