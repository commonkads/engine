import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ChainExecutionError, TaskExecutionError } from './errors.js';

describe('ChainExecutionError', () => {
  it('is an instance of both TaskExecutionError and ChainExecutionError when a step failed', () => {
    const error = new ChainExecutionError(1, 'diag', new Error('boom'), 'conclude');

    assert.ok(error instanceof TaskExecutionError);
    assert.ok(error instanceof ChainExecutionError);
  });

  it('exposes the failing step name when one is given', () => {
    const error = new ChainExecutionError(1, 'diag', new Error('boom'), 'conclude');

    assert.strictEqual(error.step, 'conclude');
  });

  it('has an empty step and no "at step" wording when no step is given', () => {
    const error = new ChainExecutionError(0, 'outer', new Error('boom'));

    assert.strictEqual(error.step, '');
    assert.ok(!error.message.includes('at step'));
  });

  it('preserves the original cause', () => {
    const cause = new Error('boom');

    const error = new ChainExecutionError(0, 'outer', cause, 'load');

    assert.strictEqual(error.cause, cause);
  });

  it('names the stage index and stage name in the message', () => {
    const error = new ChainExecutionError(2, 'summarize', new Error('boom'), 'draft');

    assert.ok(error.message.includes('2'));
    assert.ok(error.message.includes('"summarize"'));
    assert.ok(error.message.includes('boom'));
  });

  it('does not repeat the step when the cause is a TaskExecutionError', () => {
    const inner = new TaskExecutionError('llm', new Error('inference boom'));
    const error = new ChainExecutionError(1, 'second', inner, 'llm');

    assert.equal(error.message, 'Chain stage 1 "second" failed at step "llm": inference boom');
    assert.equal(error.cause, inner);
  });

  it('keeps the full message of a nested ChainExecutionError', () => {
    const inner = new ChainExecutionError(0, 'inner', new Error('boom'), 'llm');
    const error = new ChainExecutionError(2, 'outer', inner, 'llm');

    assert.equal(
      error.message,
      'Chain stage 2 "outer" failed at step "llm": Chain stage 0 "inner" failed at step "llm": boom',
    );
  });
});
