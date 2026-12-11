import { describe, it, expect } from 'vitest';
import {
  extractWidgetText,
  inferBlockCategory,
  inferBlockType,
  towerNodeToBlockNode,
} from './towerAdapter';
import { ValidationService } from './ValidationService';
import type { TowerNode, TowerStatementNode, TowerValueNode, TowerExpressionNode } from '../../@types/tower.types';
import type { ValueBrickModel, StatementBrickModel, ExpressionBrickModel } from '../../models/brick';

describe('towerAdapter', () => {
  const service = new ValidationService();

  describe('extractWidgetText & inferBlockType', () => {
    it('extracts text from label widget', () => {
      const model = {
        id: 'brick-1',
        widget: { type: 'label', text: 'Pitch 440' },
        tooltipText: 'Set pitch',
      } as unknown as ValueBrickModel;
      expect(extractWidgetText(model)).toBe('Pitch 440');
      expect(inferBlockType(model)).toBe('pitch 440');
    });

    it('extracts text from variant widget', () => {
      const model = {
        id: 'brick-2',
        widget: { type: 'variant', options: ['+', '-'], value: '+' },
        tooltipText: 'Math add',
      } as unknown as ValueBrickModel;
      expect(extractWidgetText(model)).toBe('+');
      expect(inferBlockType(model)).toBe('+');
    });

    it('falls back to tooltipText if widget has no text/value', () => {
      const model = {
        id: 'brick-3',
        widget: { type: 'graphic', src: 'icon.svg' },
        tooltipText: 'Rhythm Quarter',
      } as unknown as ValueBrickModel;
      expect(extractWidgetText(model)).toBe('Rhythm Quarter');
      expect(inferBlockType(model)).toBe('rhythm quarter');
    });
  });

  describe('inferBlockCategory', () => {
    it('infers Pitch from keyword in widget text or tooltip', () => {
      const pitchModel = {
        id: 'p-1',
        kind: 'value',
        widget: { type: 'label', text: 'pitch-frequency' },
        tooltipText: '',
      } as unknown as ValueBrickModel;
      expect(inferBlockCategory(pitchModel)).toBe('Pitch');

      const solfegeModel = {
        id: 'p-2',
        kind: 'value',
        widget: { type: 'label', text: 'solfege do' },
        tooltipText: '',
      } as unknown as ValueBrickModel;
      expect(inferBlockCategory(solfegeModel)).toBe('Pitch');
    });

    it('infers Rhythm from rhythm keywords', () => {
      const rhythmModel = {
        id: 'r-1',
        kind: 'value',
        widget: { type: 'label', text: 'tempo 120' },
        tooltipText: '',
      } as unknown as ValueBrickModel;
      expect(inferBlockCategory(rhythmModel)).toBe('Rhythm');

      const restModel = {
        id: 'r-2',
        kind: 'value',
        widget: { type: 'label', text: 'rest' },
        tooltipText: '',
      } as unknown as ValueBrickModel;
      expect(inferBlockCategory(restModel)).toBe('Rhythm');
    });

    it('infers Note from note or chord keywords', () => {
      const noteModel = {
        id: 'n-1',
        kind: 'statement',
        widget: { type: 'label', text: 'play note' },
        tooltipText: '',
      } as unknown as StatementBrickModel;
      expect(inferBlockCategory(noteModel)).toBe('Note');
    });

    it('infers Control from repeat/loop keywords', () => {
      const loopModel = {
        id: 'c-1',
        kind: 'statement',
        widget: { type: 'label', text: 'repeat 4 times' },
        tooltipText: '',
      } as unknown as StatementBrickModel;
      expect(inferBlockCategory(loopModel)).toBe('Control');
    });

    it('infers Math from operators or numbers', () => {
      const mathModel = {
        id: 'm-1',
        kind: 'expression',
        widget: { type: 'label', text: '+' },
        tooltipText: '',
      } as unknown as ExpressionBrickModel;
      expect(inferBlockCategory(mathModel)).toBe('Math');
    });

    it('falls back to Action for statement and Math for value when unknown text', () => {
      const stmtModel = {
        id: 's-1',
        kind: 'statement',
        widget: { type: 'label', text: 'custom block' },
        tooltipText: '',
      } as unknown as StatementBrickModel;
      expect(inferBlockCategory(stmtModel)).toBe('Action');

      const valModel = {
        id: 'v-1',
        kind: 'value',
        widget: { type: 'label', text: 'xyz' },
        tooltipText: '',
      } as unknown as ValueBrickModel;
      expect(inferBlockCategory(valModel)).toBe('Math');
    });
  });

  describe('towerNodeToBlockNode', () => {
    it('converts a simple value node', () => {
      const node: TowerValueNode = {
        kind: 'value',
        model: {
          id: 'v-100',
          kind: 'value',
          widget: { type: 'label', text: 'pitch 440' },
          tooltipText: '',
        } as unknown as ValueBrickModel,
        parent: null,
      };

      const blockNode = towerNodeToBlockNode(node);
      expect(blockNode.id).toBe('v-100');
      expect(blockNode.category).toBe('Pitch');
      expect(blockNode.children).toEqual([]);
    });

    it('converts statement tree with children (next, nestedNext, args)', () => {
      const childArg: TowerValueNode = {
        kind: 'value',
        model: {
          id: 'arg-1',
          kind: 'value',
          widget: { type: 'label', text: 'pitch 440' },
          tooltipText: '',
        } as unknown as ValueBrickModel,
        parent: null,
      };

      const nestedStmt: TowerStatementNode = {
        kind: 'statement',
        model: {
          id: 'nested-1',
          kind: 'statement',
          widget: { type: 'label', text: 'play note' },
          tooltipText: '',
        } as unknown as StatementBrickModel,
        prev: null,
        next: null,
        args: [],
      };

      const rootStmt: TowerStatementNode = {
        kind: 'statement',
        model: {
          id: 'root-1',
          kind: 'statement',
          widget: { type: 'label', text: 'repeat 2 times' },
          tooltipText: '',
        } as unknown as StatementBrickModel,
        prev: null,
        next: null,
        args: [childArg],
        nestedNext: nestedStmt,
      };

      const blockNode = towerNodeToBlockNode(rootStmt);
      expect(blockNode.id).toBe('root-1');
      expect(blockNode.category).toBe('Control');
      expect(blockNode.children).toHaveLength(2);
      expect(blockNode.children?.[0].id).toBe('arg-1');
      expect(blockNode.children?.[0].category).toBe('Pitch');
      expect(blockNode.children?.[0].slotIndex).toBe(0);
      expect(blockNode.children?.[1].id).toBe('nested-1');
      expect(blockNode.children?.[1].category).toBe('Note');
    });

    it('validates converted TowerNodes with ValidationService', () => {
      const noteParent: TowerStatementNode = {
        kind: 'statement',
        model: {
          id: 'note-brick',
          kind: 'statement',
          widget: { type: 'label', text: 'play note' },
          tooltipText: '',
        } as unknown as StatementBrickModel,
        prev: null,
        next: null,
        args: [],
      };

      const pitchChild: TowerValueNode = {
        kind: 'value',
        model: {
          id: 'pitch-brick',
          kind: 'value',
          widget: { type: 'label', text: 'pitch 440' },
          tooltipText: '',
        } as unknown as ValueBrickModel,
        parent: null,
      };

      const actionParent: TowerStatementNode = {
        kind: 'statement',
        model: {
          id: 'action-brick',
          kind: 'statement',
          widget: { type: 'label', text: 'start action' },
          tooltipText: '',
        } as unknown as StatementBrickModel,
        prev: null,
        next: null,
        args: [],
      };

      const noteBlock = towerNodeToBlockNode(noteParent);
      const pitchBlock = towerNodeToBlockNode(pitchChild);
      const actionBlock = towerNodeToBlockNode(actionParent);

      // Pitch in Note slot 0: Valid
      const res1 = service.validateConnection(noteBlock, pitchBlock, 0);
      expect(res1.isValid).toBe(true);

      // Pitch in Action: Invalid
      const res2 = service.validateConnection(actionBlock, pitchBlock);
      expect(res2.isValid).toBe(false);
      expect(res2.code).toBe('INVALID_PARENT');
    });
  });
});
