/**
 * Case data for an apple classification. The shape mirrors the `Apple` type in
 * the knowledge domain schema (`domain/schema.yml`). The values are constrained
 * by the task input schema, not by this type, which only documents the shape.
 * Every attribute is optional: unobserved attributes are omitted.
 */
export interface AppleInput {
  color?: string;
  taste?: string;
  firmness?: string;
  size?: string;
}
