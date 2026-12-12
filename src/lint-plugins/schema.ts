import { Schema } from "effect";

import { error, type ValidationContext } from "./diagnostics.ts";

const JsonObjectSchema = Schema.Record(Schema.String, Schema.Unknown);
export type JsonObject = typeof JsonObjectSchema.Type;

export const isObject = Schema.is(JsonObjectSchema);
export const isArray = Schema.is(Schema.Array(Schema.Unknown));
export const isNonEmptyString = Schema.is(Schema.NonEmptyString);
export const isHexColor = Schema.is(Schema.String.check(Schema.isPattern(/^#[0-9a-fA-F]{6}$/)));
const isNonEmptyArray = Schema.is(Schema.NonEmptyArray(Schema.Unknown));

// Check fields independently. One malformed field must not hide other diagnostics or remove
// valid values needed for cross-file checks.
function field<S extends Schema.Constraint>(
  schema: S,
  ruleId: string,
  expected: string,
  optional = false,
) {
  const matches = Schema.is(schema);
  return (
    context: ValidationContext,
    parent: JsonObject,
    key: string,
    filePath: string,
    pointer: string,
  ): S["Type"] | undefined => {
    const value = parent[key];
    if (value === undefined && optional) {
      return undefined;
    }
    if (matches(value)) {
      return value;
    }
    error(
      context,
      ruleId,
      filePath,
      `Expected "${key}" to be ${expected}${optional ? " when provided" : ""}.`,
      pointer,
    );
    return undefined;
  };
}

export const getObject = field(JsonObjectSchema, "schema/object", "an object");
export const getOptionalObject = field(JsonObjectSchema, "schema/object", "an object", true);
export const getString = field(Schema.NonEmptyString, "schema/string", "a non-empty string");
export const getOptionalString = field(
  Schema.NonEmptyString,
  "schema/string",
  "a non-empty string",
  true,
);
export const getBoolean = field(Schema.Boolean, "schema/boolean", "a boolean");
export const getOptionalBoolean = field(Schema.Boolean, "schema/boolean", "a boolean", true);

export function validateStringArray(
  context: ValidationContext,
  value: unknown,
  key: string,
  filePath: string,
  pointer: string,
  options: { required: boolean },
): string[] | undefined {
  if (value === undefined && !options.required) {
    return undefined;
  }

  if (!isNonEmptyArray(value)) {
    error(
      context,
      "schema/string-array",
      filePath,
      `Expected "${key}" to be a non-empty string array.`,
      pointer,
    );
    return undefined;
  }

  const strings: string[] = [];
  for (const [index, item] of value.entries()) {
    if (!isNonEmptyString(item)) {
      error(
        context,
        "schema/string-array",
        filePath,
        `Expected "${key}[${index}]" to be a non-empty string.`,
        `${pointer}/${index}`,
      );
      continue;
    }

    strings.push(item);
  }

  return strings;
}
