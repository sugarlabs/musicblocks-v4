import type { TowerNode } from '@/@types/tower.types';
import type { ArgumentConnectorMeta } from '@/@types/workspace.types';

import type { CollisionObject } from './collision';
import { makeCollisionId } from './ids';
import { listVisibleNodes } from './tower-traversal';

/**
 * Extracts argument connection points from every visible brick in a tower — fitting `input`
 * grooves (filled and empty slots) and `output` tabs. Calculates their absolute positions based
 * on the `model.position` which must be up-to-date from the tower layout pass.
 *
 * Bricks hidden inside a folded cavity contribute nothing: they are not drawn, so a snap onto one
 * would land on a slot that is not there. They rejoin the space when the fold is lifted.
 *
 * @param towerId - The ID of the tower these bricks belong to.
 * @param root - The root node of the tower tree.
 * @returns Array of collision objects and their metadata for book-keeping.
 */
export function extractArgumentConnectors(
    towerId: string,
    root: TowerNode,
): { object: CollisionObject; meta: ArgumentConnectorMeta }[] {
    const nodes = listVisibleNodes(root);
    const results: { object: CollisionObject; meta: ArgumentConnectorMeta }[] = [];

    for (const node of nodes) {
        const brickId = node.model.id;

        // The absolute position of the top-left of the brick
        const absX = node.model.position.x;
        const absY = node.model.position.y;

        const coords = node.model.getConnectorCoords();

        // Input grooves (right edge) — only drawn grooves, retaining their argument-slot indices
        if (node.kind === 'expression' || node.kind === 'statement') {
            coords.inputs.forEach((bounds, slotIndex) => {
                if (!bounds) return;
                const id = makeCollisionId();
                results.push({
                    object: {
                        id,
                        x: absX + bounds.x,
                        y: absY + bounds.y,
                        w: bounds.w,
                        h: bounds.h,
                    },
                    meta: { id, towerId, brickId, type: 'input', slotIndex },
                });
            });
        }

        // Output tab (left edge)
        if ((node.kind === 'value' || node.kind === 'expression') && coords.output) {
            const id = makeCollisionId();
            const { output } = coords;
            results.push({
                object: { id, x: absX + output.x, y: absY + output.y, w: output.w, h: output.h },
                meta: { id, towerId, brickId, type: 'output' },
            });
        }
    }

    return results;
}
