import test, { describe, it } from 'node:test';
import assert from 'node:assert';
import { ValidationService } from './ValidationService.ts';

describe('ValidationService (C4GT Issue #796 Tests)', () => {
  const service = new ValidationService();

  it('accepts Pitch block connected to a Note parent', () => {
    const noteParent = { id: 'note-1', type: 'note', category: 'Note' };
    const pitchChild = { id: 'pitch-1', type: 'pitch', category: 'Pitch' };

    const result = service.validateConnection(noteParent, pitchChild);
    assert.strictEqual(result.isValid, true);
    assert.strictEqual(result.code, 'OK');
  });

  it('rejects Pitch block connected directly to an Action parent', () => {
    const actionParent = { id: 'action-1', type: 'start', category: 'Action' };
    const pitchChild = { id: 'pitch-1', type: 'pitch', category: 'Pitch' };

    const result = service.validateConnection(actionParent, pitchChild);
    assert.strictEqual(result.isValid, false);
    assert.strictEqual(result.code, 'INVALID_PARENT');
    assert.match(result.reason, /disallowed under Action/);
  });

  it('accepts Rhythm block connected to a Note parent', () => {
    const noteParent = { id: 'note-1', type: 'note', category: 'Note' };
    const rhythmChild = { id: 'rhythm-1', type: 'quarter-note', category: 'Rhythm' };

    const result = service.validateConnection(noteParent, rhythmChild);
    assert.strictEqual(result.isValid, true);
  });

  it('rejects Rhythm block directly inside a Pitch parent', () => {
    const pitchParent = { id: 'pitch-1', type: 'pitch', category: 'Pitch' };
    const rhythmChild = { id: 'rhythm-1', type: 'quarter-note', category: 'Rhythm' };

    const result = service.validateConnection(pitchParent, rhythmChild);
    assert.strictEqual(result.isValid, false);
    assert.strictEqual(result.code, 'INVALID_PARENT');
  });

  it('accepts Pitch or Math in Note slot 0', () => {
    const noteParent = { id: 'note-1', type: 'note', category: 'Note' };
    const pitchChild = { id: 'pitch-1', type: 'pitch', category: 'Pitch' };
    const mathChild = { id: 'math-1', type: 'number', category: 'Math' };

    assert.strictEqual(service.validateConnection(noteParent, pitchChild, 0).isValid, true);
    assert.strictEqual(service.validateConnection(noteParent, mathChild, 0).isValid, true);
  });

  it('rejects Rhythm in Note slot 0 (reserved for Pitch/Math)', () => {
    const noteParent = { id: 'note-1', type: 'note', category: 'Note' };
    const rhythmChild = { id: 'rhythm-1', type: 'quarter-note', category: 'Rhythm' };

    const result = service.validateConnection(noteParent, rhythmChild, 0);
    assert.strictEqual(result.isValid, false);
    assert.strictEqual(result.code, 'INVALID_SLOT');
  });

  it('accepts Rhythm in Note slot 1', () => {
    const noteParent = { id: 'note-1', type: 'note', category: 'Note' };
    const rhythmChild = { id: 'rhythm-1', type: 'quarter-note', category: 'Rhythm' };

    const result = service.validateConnection(noteParent, rhythmChild, 1);
    assert.strictEqual(result.isValid, true);
  });

  it('rejects connection when a disallowed ancestor is present in the hierarchy', () => {
    const grandParent = { id: 'rhythm-root', type: 'rhythm', category: 'Rhythm' };
    const parent = { id: 'note-mid', type: 'note', category: 'Note', parent: grandParent };
    const child = { id: 'pitch-leaf', type: 'pitch', category: 'Pitch' };

    const result = service.validateConnection(parent, child);
    assert.strictEqual(result.isValid, false);
    assert.strictEqual(result.code, 'DISALLOWED_ANCESTOR');
  });

  it('detects and rejects circular connections', () => {
    const nodeA = { id: 'node-a', type: 'note', category: 'Note' };
    const result = service.validateConnection(nodeA, nodeA);
    assert.strictEqual(result.isValid, false);
    assert.strictEqual(result.code, 'CIRCULAR_REFERENCE');
  });

  it('detects and rejects circular connection when child is an ancestor of parent', () => {
    const grandParent = { id: 'root-1', type: 'note', category: 'Note' };
    const parent = { id: 'mid-1', type: 'note', category: 'Note', parent: grandParent };
    const result = service.validateConnection(parent, grandParent);
    assert.strictEqual(result.isValid, false);
    assert.strictEqual(result.code, 'CIRCULAR_REFERENCE');
  });

  it('validates entire nested subtree when dragging compound blocks', () => {
    const validSubtreeChild = {
      id: 'note-parent',
      type: 'note',
      category: 'Note',
      children: [
        { id: 'child-pitch', type: 'pitch', category: 'Pitch' },
        { id: 'child-rhythm', type: 'quarter-note', category: 'Rhythm' },
      ],
    };
    const actionHost = { id: 'action-host', type: 'start', category: 'Action' };

    const result = service.validateConnection(actionHost, validSubtreeChild);
    assert.strictEqual(result.isValid, true);
  });

  it('rejects compound block if any nested child in the subtree violates rules', () => {
    const invalidSubtreeChild = {
      id: 'note-parent',
      type: 'note',
      category: 'Note',
      children: [
        { id: 'bad-child', type: 'start', category: 'Action' },
      ],
    };
    const actionHost = { id: 'action-host', type: 'start', category: 'Action' };

    const result = service.validateConnection(actionHost, invalidSubtreeChild);
    assert.strictEqual(result.isValid, false);
  });

  it('returns green valid feedback state for compatible blocks', () => {
    const noteParent = { id: 'note-1', type: 'note', category: 'Note' };
    const pitchChild = { id: 'pitch-1', type: 'pitch', category: 'Pitch' };

    const validFeedback = service.getDropZoneFeedback(noteParent, pitchChild, 0);
    assert.strictEqual(validFeedback.state, 'valid');
    assert.strictEqual(validFeedback.color, 'green');
    assert.match(validFeedback.message, /Valid connection/);
  });

  it('returns red invalid feedback state for incompatible blocks', () => {
    const pitchChild = { id: 'pitch-1', type: 'pitch', category: 'Pitch' };
    const actionParent = { id: 'action-1', type: 'start', category: 'Action' };

    const invalidFeedback = service.getDropZoneFeedback(actionParent, pitchChild);
    assert.strictEqual(invalidFeedback.state, 'invalid');
    assert.strictEqual(invalidFeedback.color, 'red');
    assert.match(invalidFeedback.message, /disallowed under Action/);
  });

  it('allows registering custom block-level rules that override category rules', () => {
    service.registerBlockRule('custom-super-note', {
      allowedChildren: ['Action'],
    });

    const superNote = { id: 's-1', type: 'custom-super-note', category: 'Note' };
    const actionChild = { id: 'a-1', type: 'start', category: 'Action' };

    const result = service.validateConnection(superNote, actionChild);
    assert.strictEqual(result.isValid, true);
  });
});