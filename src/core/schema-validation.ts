import Ajv, { type ValidateFunction } from 'ajv';

const compiled = new WeakMap<object, ValidateFunction>();

/**
 * Validates `value` against a JSON Schema. Returns the Ajv errors, or an empty
 * array when valid. Compiled validators are cached per schema object, so a
 * task's schema is compiled once rather than on every run.
 */
export function validateAgainstSchema(schema: object, value: unknown): object[] {
  let validate = compiled.get(schema);
  if (!validate) {
    validate = new Ajv.Ajv().compile(schema);
    compiled.set(schema, validate);
  }
  return validate(value) ? [] : [...(validate.errors ?? [])];
}
