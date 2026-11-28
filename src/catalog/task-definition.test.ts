import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { loadTaskDefinition, parseTaskDefinition, TaskDefinitionError } from './task-definition.js';

const VALID_YAML = `
name: vital-signs-assessment
goal: "Assess whether vital sign readings are within clinically acceptable ranges."
roles:
  input: [case-data]
  output: [assessment-result]
template: assessment-with-abstraction
role-mappings:
  ontology: domain/schema.yml
  norms: inference/norms.yml
`.trim();

describe('parseTaskDefinition', () => {
  it('maps the kebab-case role-mappings key to roleMappings', () => {
    const def = parseTaskDefinition(VALID_YAML, 'task.yml');

    assert.deepStrictEqual(def, {
      name: 'vital-signs-assessment',
      goal: 'Assess whether vital sign readings are within clinically acceptable ranges.',
      roles: { input: ['case-data'], output: ['assessment-result'] },
      template: 'assessment-with-abstraction',
      roleMappings: { ontology: 'domain/schema.yml', norms: 'inference/norms.yml' },
    });
  });

  it('includes input and output JSON Schemas when they are declared', () => {
    const yaml = `${VALID_YAML}\ninput:\n  type: object\noutput:\n  type: object\n`;

    const def = parseTaskDefinition(yaml, 'task.yml');

    assert.deepStrictEqual(def.input, { type: 'object' });
  });

  it('throws TaskDefinitionError naming the field when name is missing', () => {
    const yaml = VALID_YAML.replace('name: vital-signs-assessment\n', '');

    assert.throws(
      () => parseTaskDefinition(yaml, 'task.yml'),
      (err: unknown) =>
        err instanceof TaskDefinitionError &&
        err.message.includes('task.yml is missing required field: name'),
    );
  });

  it('throws TaskDefinitionError when role-mappings is absent', () => {
    const yaml = VALID_YAML.slice(0, VALID_YAML.indexOf('role-mappings:'));

    assert.throws(() => parseTaskDefinition(yaml, 'task.yml'), TaskDefinitionError);
  });

  it('throws TaskDefinitionError for malformed YAML', () => {
    assert.throws(() => parseTaskDefinition('name: [unclosed', 'task.yml'), TaskDefinitionError);
  });
});

describe('loadTaskDefinition', () => {
  it('throws TaskDefinitionError when the task file does not exist', () => {
    assert.throws(() => loadTaskDefinition('/nonexistent/path/task.yml'), TaskDefinitionError);
  });
});
