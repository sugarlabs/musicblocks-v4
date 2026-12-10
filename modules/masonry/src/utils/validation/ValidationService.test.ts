import { describe, it, expect, beforeEach } from 'vitest';
import { ValidationService, BlockNode } from './ValidationService';

describe('ValidationService (C4GT Issue #796)', () => {
  let service: ValidationService;

  beforeEach(() => {
    service = new ValidationService();
  });

  describe('Direct Parent-Child Connection Rules', () => {
    it('accepts Pitch block connected to a Note parent', () => {
      const noteParent: BlockNode = { id: 'note-1', type: 'note', category: 'Note' };
      const pitchChild: BlockNode = { id: 'pitch-1', type: 'pitch', category: 'Pitch' };

      const result = service.validateConnection(noteParent, pitchChild);
      expect(result.isValid).toBe(true);
      expect(result.code).toBe('OK');
    });

    it('rejects Pitch block connected directly to an Action parent', () => {
      const actionParent: BlockNode = { id: 'action-1', type: 'start', category: 'Action' };
      const pitchChild: BlockNode = { id: 'pitch-1', type: 'pitch', category: 'Pitch' };

      const result = service.validateConnection(actionParent, pitchChild);
      expect(result.isValid).toBe(false);
      expect(result.code).toBe('INVALID_PARENT');
      expect(result.reason).toContain('disallowed under Action');
    });

    it('accepts Rhythm block connected to a Note parent', () => {
      const noteParent: BlockNode = { id: 'note-1', type: 'note', category: 'Note' };
      const rhythmChild: BlockNode = { id: 'rhythm-1', type: 'quarter-note', category: 'Rhythm' };

      const result = service.validateConnection(noteParent, rhythmChild);
      expect(result.isValid).toBe(true);
    });

    it('rejects Rhythm block directly inside a Pitch parent', () => {
      const pitchParent: BlockNode = { id: 'pitch-1', type: 'pitch', category: 'Pitch' };
      const rhythmChild: BlockNode = { id: 'rhythm-1', type: 'quarter-note', category: 'Rhythm' };

      const result = service.validateConnection(pitchParent, rhythmChild);
      expect(result.isValid).toBe(false);
      expect(result.code).toBe('INVALID_PARENT');
    });
  });

  describe('Slot-Specific Argument Rules', () => {
    it('accepts Pitch or Math in Note slot 0', () => {
      const noteParent: BlockNode = { id: 'note-1', type: 'note', category: 'Note' };
      const pitchChild: BlockNode = { id: 'pitch-1', type: 'pitch', category: 'Pitch' };
      const mathChild: BlockNode = { id: 'math-1', type: 'number', category: 'Math' };

      expect(service.validateConnection(noteParent, pitchChild, 0).isValid).toBe(true);
      expect(service.validateConnection(noteParent, mathChild, 0).isValid).toBe(true);
    });

    it('rejects Rhythm in Note slot 0 (reserved for Pitch/Math)', () => {
      const noteParent: BlockNode = { id: 'note-1', type: 'note', category: 'Note' };
      const rhythmChild: BlockNode = { id: 'rhythm-1', type: 'quarter-note', category: 'Rhythm' };

      const result = service.validateConnection(noteParent, rhythmChild, 0);
      expect(result.isValid).toBe(false);
      expect(result.code).toBe('INVALID_SLOT');
    });

    it('accepts Rhythm in Note slot 1', () => {
      const noteParent: BlockNode = { id: 'note-1', type: 'note', category: 'Note' };
      const rhythmChild: BlockNode = { id: 'rhythm-1', type: 'quarter-note', category: 'Rhythm' };

      const result = service.validateConnection(noteParent, rhythmChild, 1);
      expect(result.isValid).toBe(true);
    });
  });

  describe('Recursive Ancestor & Subtree Validation', () => {
    it('rejects connection when a disallowed ancestor is present in the hierarchy', () => {
      const grandParent: BlockNode = { id: 'rhythm-root', type: 'rhythm', category: 'Rhythm' };
      const parent: BlockNode = { id: 'note-mid', type: 'note', category: 'Note', parent: grandParent };
      const child: BlockNode = { id: 'pitch-leaf', type: 'pitch', category: 'Pitch' };

      const result = service.validateConnection(parent, child);
      expect(result.isValid).toBe(false);
      expect(result.code).toBe('DISALLOWED_ANCESTOR');
    });

    it('detects and rejects circular connections', () => {
      const nodeA: BlockNode = { id: 'node-a', type: 'note', category: 'Note' };
      const result = service.validateConnection(nodeA, nodeA);
      expect(result.isValid).toBe(false);
      expect(result.code).toBe('CIRCULAR_REFERENCE');
    });

    it('detects and rejects circular connection when child is an ancestor of parent', () => {
      const grandParent: BlockNode = { id: 'root-1', type: 'note', category: 'Note' };
      const parent: BlockNode = { id: 'mid-1', type: 'note', category: 'Note', parent: grandParent };
      const result = service.validateConnection(parent, grandParent);
      expect(result.isValid).toBe(false);
      expect(result.code).toBe('CIRCULAR_REFERENCE');
    });

    it('validates entire nested subtree when dragging compound blocks', () => {
      const validSubtreeChild: BlockNode = {
        id: 'note-parent',
        type: 'note',
        category: 'Note',
        children: [
          { id: 'child-pitch', type: 'pitch', category: 'Pitch' },
          { id: 'child-rhythm', type: 'quarter-note', category: 'Rhythm' },
        ],
      };
      const actionHost: BlockNode = { id: 'action-host', type: 'start', category: 'Action' };

      const result = service.validateConnection(actionHost, validSubtreeChild);
      expect(result.isValid).toBe(true);
    });

    it('checks a dragged subtree against the ancestry of the proposed drop target', () => {
      const rhythm: BlockNode = { id: 'rhythm', type: 'tempo', category: 'Rhythm' };
      const control: BlockNode = { id: 'control', type: 'repeat', category: 'Control', parent: rhythm };
      const note: BlockNode = {
        id: 'note',
        type: 'note',
        category: 'Note',
        children: [{ id: 'pitch', type: 'pitch', category: 'Pitch' }],
      };

      expect(service.validateConnection(control, note).code).toBe('DISALLOWED_ANCESTOR');
      expect(note.parent).toBeUndefined();
    });

    it('rejects compound block if any nested child in the subtree violates rules', () => {
      const invalidSubtreeChild: BlockNode = {
        id: 'note-parent',
        type: 'note',
        category: 'Note',
        children: [
          // Invalid: Action block nested inside Note
          { id: 'bad-child', type: 'start', category: 'Action' },
        ],
      };
      const actionHost: BlockNode = { id: 'action-host', type: 'start', category: 'Action' };

      const result = service.validateConnection(actionHost, invalidSubtreeChild);
      expect(result.isValid).toBe(false);
    });
  });

  describe('Real-time Drag Feedback API', () => {
    it('returns green valid feedback state for compatible blocks', () => {
      const noteParent: BlockNode = { id: 'note-1', type: 'note', category: 'Note' };
      const pitchChild: BlockNode = { id: 'pitch-1', type: 'pitch', category: 'Pitch' };

      const feedback = service.getDropZoneFeedback(noteParent, pitchChild, 0);
      expect(feedback.state).toBe('valid');
      expect(feedback.color).toBe('green');
      expect(feedback.message).toContain('Valid connection');
    });

    it('returns red invalid feedback state for incompatible blocks', () => {
      const actionParent: BlockNode = { id: 'action-1', type: 'start', category: 'Action' };
      const pitchChild: BlockNode = { id: 'pitch-1', type: 'pitch', category: 'Pitch' };

      const feedback = service.getDropZoneFeedback(actionParent, pitchChild);
      expect(feedback.state).toBe('invalid');
      expect(feedback.color).toBe('red');
      expect(feedback.message).toContain('disallowed under Action');
    });
  });

  describe('Extensibility', () => {
    it('allows registering custom block-level rules that override category rules', () => {
      service.registerBlockRule('custom-super-note', {
        allowedChildren: ['Action'], // Special override
      });

      const superNote: BlockNode = { id: 's-1', type: 'custom-super-note', category: 'Note' };
      const actionChild: BlockNode = { id: 'a-1', type: 'start', category: 'Action' };

      const result = service.validateConnection(superNote, actionChild);
      expect(result.isValid).toBe(true);
    });
  });
});
