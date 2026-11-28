import { readFileSync } from 'node:fs';

import { parse as parseYaml, YAMLParseError } from 'yaml';

export interface TaskDefinition {
  name: string;
  goal: string;
  roles: { input: string[]; output: string[] };
  template: string;
  roleMappings: Record<string, string>;
  input?: object;
  output?: object;
}

export class TaskDefinitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TaskDefinitionError';
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function missingField(sourcePath: string, field: string): TaskDefinitionError {
  return new TaskDefinitionError(
    `TaskDefinition at ${sourcePath} is missing required field: ${field}`,
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireNonEmptyString(
  obj: Record<string, unknown>,
  field: string,
  sourcePath: string,
): string {
  const value = obj[field];
  if (typeof value !== 'string' || value.trim() === '') {
    throw missingField(sourcePath, field);
  }
  return value;
}

function requireStringArray(value: unknown, field: string, sourcePath: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw missingField(sourcePath, field);
  }
  return value;
}

function requireStringRecord(
  value: unknown,
  field: string,
  sourcePath: string,
): Record<string, string> {
  if (!isPlainObject(value)) {
    throw missingField(sourcePath, field);
  }
  const entries = Object.entries(value);
  if (!entries.every(([, v]) => typeof v === 'string')) {
    throw missingField(sourcePath, field);
  }
  return Object.fromEntries(entries) as Record<string, string>;
}

/** Parses and validates a task definition from YAML text. `sourcePath` is used only in error messages. */
export function parseTaskDefinition(raw: string, sourcePath: string): TaskDefinition {
  let parsed: unknown;
  try {
    parsed = parseYaml(raw);
  } catch (err) {
    if (err instanceof YAMLParseError) {
      throw new TaskDefinitionError(
        `Failed to parse TaskDefinition at ${sourcePath}: ${err.message}`,
      );
    }
    throw err;
  }

  const obj = isPlainObject(parsed) ? parsed : {};
  const roles = obj['roles'];
  if (!isPlainObject(roles)) {
    throw missingField(sourcePath, 'roles');
  }

  const input = obj['input'];
  const output = obj['output'];

  return {
    name: requireNonEmptyString(obj, 'name', sourcePath),
    goal: requireNonEmptyString(obj, 'goal', sourcePath),
    roles: {
      input: requireStringArray(roles['input'], 'roles.input', sourcePath),
      output: requireStringArray(roles['output'], 'roles.output', sourcePath),
    },
    template: requireNonEmptyString(obj, 'template', sourcePath),
    roleMappings: requireStringRecord(obj['role-mappings'], 'role-mappings', sourcePath),
    ...(isPlainObject(input) && { input }),
    ...(isPlainObject(output) && { output }),
  };
}

/** Reads and validates a task definition YAML file from the local filesystem. */
export function loadTaskDefinition(taskPath: string): TaskDefinition {
  let raw: string;
  try {
    raw = readFileSync(taskPath, 'utf-8');
  } catch (err) {
    throw new TaskDefinitionError(
      `Failed to read TaskDefinition at ${taskPath}: ${errorMessage(err)}`,
    );
  }
  return parseTaskDefinition(raw, taskPath);
}
