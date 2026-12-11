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

import {
  extractWidgetText,
  inferBlockCategory,
  inferBlockType,
  towerNodeToBlockNode,
} from './towerAdapter.ts';

describe('towerAdapter & Editor Integration (C4GT Issue #796 Tests)', () => {
  const service = new ValidationService();

  it('infers correct block categories from BrickModel attributes', () => {
    assert.strictEqual(inferBlockCategory({ id: '1', kind: 'value', widget: { type: 'label', text: 'Pitch 440' } }), 'Pitch');
    assert.strictEqual(inferBlockCategory({ id: '2', kind: 'value', widget: { type: 'label', text: 'solfege do' } }), 'Pitch');
    assert.strictEqual(inferBlockCategory({ id: '3', kind: 'value', widget: { type: 'label', text: 'tempo 120' } }), 'Rhythm');
    assert.strictEqual(inferBlockCategory({ id: '4', kind: 'value', widget: { type: 'label', text: 'quarter note value' } }), 'Rhythm');
    assert.strictEqual(inferBlockCategory({ id: '5', kind: 'statement', widget: { type: 'label', text: 'play note' } }), 'Note');
    assert.strictEqual(inferBlockCategory({ id: '6', kind: 'statement', widget: { type: 'label', text: 'repeat 5 times' } }), 'Control');
    assert.strictEqual(inferBlockCategory({ id: '7', kind: 'expression', widget: { type: 'label', text: '+' } }), 'Math');
    assert.strictEqual(inferBlockCategory({ id: '8', kind: 'statement', widget: { type: 'label', text: 'start action' } }), 'Action');
  });

  it('extracts widget text and infers normalized block types', () => {
    assert.strictEqual(extractWidgetText({ widget: { type: 'label', text: 'Play Sound' } }), 'Play Sound');
    assert.strictEqual(extractWidgetText({ widget: { type: 'variant', value: 'multiply' } }), 'multiply');
    assert.strictEqual(extractWidgetText({ tooltipText: 'Fallback Tooltip' }), 'Fallback Tooltip');
    assert.strictEqual(inferBlockType({ id: 'b-1', widget: { type: 'label', text: 'Play Sound' } }), 'play sound');
  });

  it('converts TowerNode to BlockNode with children and slots', () => {
    const pitchChild = {
      kind: 'value',
      model: { id: 'p-1', kind: 'value', widget: { type: 'label', text: 'pitch 440' } },
      parent: null,
    };
    const noteNode = {
      kind: 'statement',
      model: { id: 'n-1', kind: 'statement', widget: { type: 'label', text: 'play note' } },
      prev: null,
      next: null,
      args: [pitchChild],
    };

    const blockNode = towerNodeToBlockNode(noteNode);
    assert.strictEqual(blockNode.id, 'n-1');
    assert.strictEqual(blockNode.category, 'Note');
    assert.strictEqual(blockNode.children.length, 1);
    assert.strictEqual(blockNode.children[0].id, 'p-1');
    assert.strictEqual(blockNode.children[0].category, 'Pitch');
    assert.strictEqual(blockNode.children[0].slotIndex, 0);
  });

  it('validates connection between adapted TowerNodes correctly', () => {
    const noteParent = towerNodeToBlockNode({
      kind: 'statement',
      model: { id: 'note-1', kind: 'statement', widget: { type: 'label', text: 'play note' } },
      prev: null,
      next: null,
      args: [],
    });

    const pitchChild = towerNodeToBlockNode({
      kind: 'value',
      model: { id: 'pitch-1', kind: 'value', widget: { type: 'label', text: 'pitch 440' } },
      parent: null,
    });

    const actionParent = towerNodeToBlockNode({
      kind: 'statement',
      model: { id: 'action-1', kind: 'statement', widget: { type: 'label', text: 'start action' } },
      prev: null,
      next: null,
      args: [],
    });

    // Note parent accepting Pitch child: Valid
    const validResult = service.validateConnection(noteParent, pitchChild, 0);
    assert.strictEqual(validResult.isValid, true);

    // Action parent directly accepting Pitch child: Invalid (triggers red outline & drop rejection)
    const invalidResult = service.validateConnection(actionParent, pitchChild);
    assert.strictEqual(invalidResult.isValid, false);
    assert.strictEqual(invalidResult.code, 'INVALID_PARENT');

    // UI feedback for SnapHintOverlay
    const validFeedback = service.getDropZoneFeedback(noteParent, pitchChild, 0);
    assert.strictEqual(validFeedback.color, 'green');

    const invalidFeedback = service.getDropZoneFeedback(actionParent, pitchChild);
    assert.strictEqual(invalidFeedback.color, 'red');
  });

  it('correctly adapts and enforces ancestor validation', () => {
    const rhythmGrandparent = {
      kind: 'value',
      model: { id: 'rhythm-gp', kind: 'value', widget: { type: 'label', text: 'rhythm tempo' } },
      parent: null,
    };
    const noteParent = {
      kind: 'statement',
      model: { id: 'note-p', kind: 'statement', widget: { type: 'label', text: 'note' } },
      parent: rhythmGrandparent,
      prev: null,
      next: null,
      args: [],
    };
    const pitchChild = {
      kind: 'value',
      model: { id: 'pitch-c', kind: 'value', widget: { type: 'label', text: 'pitch 440' } },
      parent: null,
    };

    const parentBlock = towerNodeToBlockNode(noteParent);
    const childBlock = towerNodeToBlockNode(pitchChild);

    const result = service.validateConnection(parentBlock, childBlock);
    assert.strictEqual(result.isValid, false);
    assert.strictEqual(result.code, 'DISALLOWED_ANCESTOR');
  });
});
