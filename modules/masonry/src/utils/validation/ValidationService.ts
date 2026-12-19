/**
 * ValidationService - Real-time Block Connection Validation Engine for Music Blocks Visual Editor
 *
 * Enforces semantic parent-child connection rules and recursive ancestry constraints
 * for block snapping during drag-and-drop operations.
 */

export type BlockCategory = 'Action' | 'Math' | 'Pitch' | 'Rhythm' | 'Note' | 'Control' | 'Unknown';

export interface BlockNode {
  id: string;
  type: string;
  category: BlockCategory;
  parent?: BlockNode | null;
  children?: BlockNode[];
  slotIndex?: number;
}

export interface ValidationRule {
  /** Allowed direct parent categories or block types */
  allowedParents?: (BlockCategory | string)[];
  /** Explicitly disallowed parent categories or block types */
  disallowedParents?: (BlockCategory | string)[];
  /** Allowed direct child categories or block types */
  allowedChildren?: (BlockCategory | string)[];
  /** Disallowed ancestors anywhere in the parent chain */
  disallowedAncestors?: (BlockCategory | string)[];
  /** Per-slot category restrictions for argument slots */
  slotRules?: Record<number, (BlockCategory | string)[]>;
}

export interface ValidationResult {
  isValid: boolean;
  code?: 'OK' | 'INVALID_PARENT' | 'DISALLOWED_ANCESTOR' | 'INVALID_SLOT' | 'CIRCULAR_REFERENCE' | 'DISALLOWED_DESCENDANT';
  reason?: string;
}

export interface DropZoneFeedback {
  state: 'valid' | 'invalid' | 'neutral';
  color: 'green' | 'red' | 'gray';
  message?: string;
}

export class ValidationService {
  private rules: Map<string, ValidationRule> = new Map();
  private categoryRules: Map<BlockCategory, ValidationRule> = new Map();

  constructor() {
    this.registerDefaultRules();
  }

  /**
   * Registers default semantic connection rules for Music Blocks core categories.
   */
  private registerDefaultRules(): void {
    // Pitch blocks (e.g., pitch, note-frequency) must be placed inside Note or sound-producing blocks
    this.registerCategoryRule('Pitch', {
      allowedParents: ['Note', 'Math'],
      disallowedParents: ['Action'],
      disallowedAncestors: ['Rhythm'],
    });

    // Rhythm blocks (e.g., duration, tempo) belong to Note or Control structures
    this.registerCategoryRule('Rhythm', {
      allowedParents: ['Note', 'Control', 'Math'],
      disallowedParents: ['Pitch'],
    });

    // Math blocks can connect to numerical argument slots across Note, Pitch, Rhythm, or other Math blocks
    this.registerCategoryRule('Math', {
      allowedParents: ['Note', 'Pitch', 'Rhythm', 'Math', 'Control'],
    });

    // Note blocks are statement/expression blocks executed in Action, Control, or Start flows
    this.registerCategoryRule('Note', {
      allowedParents: ['Action', 'Control', 'Start'],
      allowedChildren: ['Pitch', 'Rhythm', 'Math'],
      slotRules: {
        0: ['Pitch', 'Math'],   // Pitch argument slot
        1: ['Rhythm', 'Math'],  // Rhythm/Duration argument slot
      },
    });

    // Action and Control blocks structure the program execution
    this.registerCategoryRule('Action', {
      allowedParents: ['Action', 'Control', 'Start'],
      allowedChildren: ['Action', 'Control', 'Note'],
    });
  }

  /**
   * Registers a specific rule for an individual block type.
   */
  public registerBlockRule(type: string, rule: ValidationRule): void {
    this.rules.set(type, rule);
  }

  /**
   * Registers a default rule for an entire block category.
   */
  public registerCategoryRule(category: BlockCategory, rule: ValidationRule): void {
    this.categoryRules.set(category, rule);
  }

  /**
   * Retrieves the active rule for a block, prioritizing block-specific rules over category rules.
   */
  public getRule(node: BlockNode): ValidationRule | undefined {
    return this.rules.get(node.type) || this.categoryRules.get(node.category);
  }

  /**
   * Evaluates if a connection between a parent and child block is semantically valid.
   */
  public validateConnection(
    parent: BlockNode,
    child: BlockNode,
    slotIndex?: number,
    visited = new Set<string>()
  ): ValidationResult {
    // 1. Guard against circular connections
    if (parent.id === child.id || visited.has(child.id)) {
      return {
        isValid: false,
        code: 'CIRCULAR_REFERENCE',
        reason: 'Circular reference detected: a block cannot connect to itself or its descendants.',
      };
    }

    // Guard against connecting a block to its own descendant (would create a cycle)
    let ancestor = parent.parent;
    let cycleDepth = 0;
    while (ancestor && cycleDepth < 100) {
      if (ancestor.id === child.id) {
        return {
          isValid: false,
          code: 'CIRCULAR_REFERENCE',
          reason: 'Circular reference detected: cannot connect a block as a child of its own descendant.',
        };
      }
      ancestor = ancestor.parent;
      cycleDepth++;
    }

    visited.add(child.id);

    const childRule = this.getRule(child);
    const parentRule = this.getRule(parent);

    // 2. Validate direct parent compatibility
    if (childRule) {
      if (childRule.disallowedParents) {
        if (
          childRule.disallowedParents.includes(parent.category) ||
          childRule.disallowedParents.includes(parent.type)
        ) {
          return {
            isValid: false,
            code: 'INVALID_PARENT',
            reason: `${child.category} block (${child.type}) is explicitly disallowed under ${parent.category} block (${parent.type}).`,
          };
        }
      }

      if (childRule.allowedParents && childRule.allowedParents.length > 0) {
        const matchesCategory = childRule.allowedParents.includes(parent.category);
        const matchesType = childRule.allowedParents.includes(parent.type);
        const parentExplicitlyAllows =
          parentRule?.allowedChildren &&
          (parentRule.allowedChildren.includes(child.category) ||
            parentRule.allowedChildren.includes(child.type));

        if (!matchesCategory && !matchesType && !parentExplicitlyAllows) {
          return {
            isValid: false,
            code: 'INVALID_PARENT',
            reason: `${child.category} block (${child.type}) requires a parent of type: [${childRule.allowedParents.join(', ')}].`,
          };
        }
      }
    }

    // 3. Validate parent's allowed children & slot-specific restrictions
    if (parentRule) {
      if (parentRule.allowedChildren && parentRule.allowedChildren.length > 0) {
        const matchesCategory = parentRule.allowedChildren.includes(child.category);
        const matchesType = parentRule.allowedChildren.includes(child.type);
        if (!matchesCategory && !matchesType) {
          return {
            isValid: false,
            code: 'INVALID_PARENT',
            reason: `${parent.category} block (${parent.type}) cannot accept children of category ${child.category}.`,
          };
        }
      }

      if (slotIndex !== undefined && parentRule.slotRules && parentRule.slotRules[slotIndex]) {
        const allowedInSlot = parentRule.slotRules[slotIndex];
        const matchesCategory = allowedInSlot.includes(child.category);
        const matchesType = allowedInSlot.includes(child.type);
        if (!matchesCategory && !matchesType) {
          return {
            isValid: false,
            code: 'INVALID_SLOT',
            reason: `Slot #${slotIndex} on ${parent.type} only accepts: [${allowedInSlot.join(', ')}]. Got ${child.category}.`,
          };
        }
      }
    }

    // 4. Validate ancestor chain recursively
    const ancestorCheck = this.validateAncestors(parent, child);
    if (!ancestorCheck.isValid) {
      return ancestorCheck;
    }

    // 5. Validate child's subtree recursively
    if (child.children && child.children.length > 0) {
      const placedChild = { ...child, parent };
      for (const nestedChild of child.children) {
        const nestedCheck = this.validateConnection(
          placedChild,
          nestedChild,
          nestedChild.slotIndex,
          new Set(visited)
        );
        if (!nestedCheck.isValid) {
          return nestedCheck;
        }
      }
    }

    return { isValid: true, code: 'OK' };
  }

  /**
   * Recursively validates the ancestor chain to ensure no circular ancestry or disallowed ancestors are present.
   */
  public validateAncestors(parent: BlockNode, child: BlockNode): ValidationResult {
    let current: BlockNode | null | undefined = parent;
    const maxDepth = 100;
    let depth = 0;
    const childRule = this.getRule(child);

    while (current && depth < maxDepth) {
      // Guard against connecting a block to its own descendant
      if (current.id === child.id) {
        return {
          isValid: false,
          code: 'CIRCULAR_REFERENCE',
          reason: 'Circular reference detected: cannot connect a block as a child of its own descendant.',
        };
      }

      if (
        childRule &&
        childRule.disallowedAncestors &&
        (childRule.disallowedAncestors.includes(current.category) ||
          childRule.disallowedAncestors.includes(current.type))
      ) {
        return {
          isValid: false,
          code: 'DISALLOWED_ANCESTOR',
          reason: `${child.category} block cannot be placed inside an ancestor tree containing ${current.category} (${current.type}).`,
        };
      }
      current = current.parent;
      depth++;
    }

    return { isValid: true, code: 'OK' };
  }

  /**
   * Generates real-time visual feedback for drag-and-drop hover states.
   */
  public getDropZoneFeedback(parent: BlockNode, child: BlockNode, slotIndex?: number): DropZoneFeedback {
    const validation = this.validateConnection(parent, child, slotIndex);
    if (validation.isValid) {
      return {
        state: 'valid',
        color: 'green',
        message: 'Valid connection: ready to snap.',
      };
    }
    return {
      state: 'invalid',
      color: 'red',
      message: validation.reason || 'Invalid block connection.',
    };
  }
}

/**
 * Shared singleton instance of ValidationService for workspace and drag interactions.
 */
export const validationService = new ValidationService();
