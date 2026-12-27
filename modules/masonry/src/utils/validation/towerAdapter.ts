/**
 * towerAdapter - Adapter bridging TowerNode data structures to ValidationService BlockNode representations.
 *
 * Implements category inference and structural tree conversion for real-time connection validation.
 */

import type { TowerNode } from '../../@types/tower.types';
import type { BrickModel } from '../../models/brick';
import type { BlockCategory, BlockNode } from './ValidationService';

/**
 * Extracts a human-readable text label or value from a brick model.
 */
export function extractWidgetText(model: BrickModel): string {
  if (model.widget) {
    if ('text' in model.widget && typeof model.widget.text === 'string') {
      return model.widget.text;
    }
    if ('value' in model.widget && typeof model.widget.value === 'string') {
      return model.widget.value;
    }
  }
  return model.tooltipText || '';
}

/**
 * Infers semantic BlockCategory from a BrickModel's widget text, tooltip, or kind.
 */
export function inferBlockCategory(model: BrickModel): BlockCategory {
  const text = (extractWidgetText(model) || model.tooltipText || '').toLowerCase();

  if (text.includes('pitch') || text.includes('solfege') || text.includes('hertz')) return 'Pitch';
  if (
    text.includes('rhythm') ||
    text.includes('rest') ||
    text.includes('tempo') ||
    text.includes('meter') ||
    text.includes('note value')
  ) {
    return 'Rhythm';
  }
  if (text.includes('note') || text.includes('chord')) return 'Note';
  if (text.includes('start') || text.includes('action')) return 'Action';
  if (text.includes('math') || text.includes('number') || ['+', '-', '*', '/', '='].some((op) => text.includes(op))) {
    return 'Math';
  }
  if (text.includes('repeat') || text.includes('if') || text.includes('loop')) return 'Control';

  if (model.kind === 'statement') return 'Action';
  if (model.kind === 'value') return 'Math';
  return 'Unknown';
}

/**
 * Infers block type identifier string.
 */
export function inferBlockType(model: BrickModel): string {
  const text = extractWidgetText(model);
  return (text || model.tooltipText || model.id || 'unknown').toLowerCase();
}

/**
 * Traverses parent/prev pointers to build the ancestor BlockNode hierarchy.
 */
function buildAncestorBlockNode(node: TowerNode, seen = new Set<string>()): BlockNode | undefined {
  if (seen.has(node.model.id)) return undefined;
  seen.add(node.model.id);

  let parentNode: TowerNode | null = null;
  if ('parent' in node && node.parent) {
    parentNode = node.parent;
  } else if (node.kind === 'statement' && node.prev) {
    parentNode = node.prev;
  }
  if (!parentNode || seen.has(parentNode.model.id)) return undefined;

  const category = inferBlockCategory(parentNode.model);
  const type = inferBlockType(parentNode.model);

  const ancestorBlockNode: BlockNode = {
    id: parentNode.model.id,
    type,
    category,
    parent: buildAncestorBlockNode(parentNode, seen),
  };
  return ancestorBlockNode;
}

/**
 * Converts a TowerNode into a BlockNode tree suitable for ValidationService.
 */
export function towerNodeToBlockNode(
  node: TowerNode,
  parent?: BlockNode | null,
  slotIndex?: number,
  options?: { walkUp?: boolean }
): BlockNode {
  const category = inferBlockCategory(node.model);
  const type = inferBlockType(node.model);

  let parentNode: BlockNode | null | undefined = parent;
  if (parentNode === undefined && options?.walkUp !== false) {
    parentNode = buildAncestorBlockNode(node);
  }

  const blockNode: BlockNode = {
    id: node.model.id,
    type,
    category,
    parent: parentNode,
    slotIndex,
    children: [],
  };

  if ('args' in node && Array.isArray(node.args)) {
    node.args.forEach((argChild, idx) => {
      if (argChild) {
        blockNode.children?.push(towerNodeToBlockNode(argChild, blockNode, idx, { walkUp: false }));
      }
    });
  }

  if (node.kind === 'statement') {
    if (node.nestedNext) {
      blockNode.children?.push(towerNodeToBlockNode(node.nestedNext, blockNode, undefined, { walkUp: false }));
    }
    if (node.next) {
      blockNode.children?.push(towerNodeToBlockNode(node.next, blockNode, undefined, { walkUp: false }));
    }
  }

  return blockNode;
}
