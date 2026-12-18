import type { Point } from '@/@types/common.types';

import type { ArgumentConnection } from '@/utils/argument-connect';
import type { StatementConnection } from '@/utils/statement-connect';
import { useWorkspaceStore } from '@/stores/workspace';
import { useBrickLayoutStore } from '@/stores/brick';
import {
    resolveArgumentConnection,
    resolveBlockedArgumentConnection,
} from '@/utils/argument-connect';
import {
    resolveBlockedStatementConnection,
    resolveStatementConnection,
} from '@/utils/statement-connect';
import { ActiveTargetMeta } from '@/stores/connection-preview';

import { SCALE_LEVEL_CONFIG } from '@/utils/constants';

/**
 * Calculates the exact X/Y workspace coordinate where a dragged brick should snap
 * if it connects to a Statement socket (like 'next' or 'nestedNext').
 * It computes the delta between the dragged brick's connector and the host's connector,
 * accounting for scale and stroke width.
 */
export function computeStatementPreview(
    connection: StatementConnection,
    store: ReturnType<typeof useWorkspaceStore.getState>,
): { isValid: boolean; snapPosition: Point } {
    const hostTower = store.towers[connection.hostTowerId];
    if (!hostTower) return { isValid: false, snapPosition: { x: 0, y: 0 } };

    const hostCoords = useBrickLayoutStore.getState().coords[connection.parent.model.id] || {
        x: 0,
        y: 0,
    };

    const hostScale = SCALE_LEVEL_CONFIG[connection.parent.model.scaleLevel].brickScale;
    const hostBounds = connection.parent.model.getConnectorCoords()[connection.socket];
    const hx = hostCoords.x + (hostBounds ? hostBounds.x * hostScale : 0);
    const hy = hostCoords.y + (hostBounds ? hostBounds.y * hostScale : 0);

    const draggedScale = SCALE_LEVEL_CONFIG[connection.child.model.scaleLevel].brickScale;
    const draggedBounds = connection.child.model.getConnectorCoords().prev;
    const dx = draggedBounds ? draggedBounds.x * draggedScale : 0;
    const dy = draggedBounds ? draggedBounds.y * draggedScale : 0;

    const strokeWidthOffset = 2 * hostScale; // STROKE_WIDTH = 2
    const snapX = hx - dx;
    // The layout engine makes strokes abut rather than overlap, which introduces a gap
    // equal to the stroke width between the mathematical notch centres.
    const snapY = hy - dy + strokeWidthOffset;

    return {
        isValid: true,
        snapPosition: { x: snapX, y: snapY },
    };
}

/**
 * Calculates the exact X/Y workspace coordinate where a dragged brick should snap
 * if it connects to an Argument socket (an input slot).
 * Similar to statement preview but adjusts coordinates specifically for horizontal abutment.
 */
export function computeArgumentPreview(
    connection: ArgumentConnection,
    store: ReturnType<typeof useWorkspaceStore.getState>,
): { isValid: boolean; snapPosition: Point } {
    const hostTower = store.towers[connection.hostTowerId];
    if (!hostTower) return { isValid: false, snapPosition: { x: 0, y: 0 } };

    const hostCoords = useBrickLayoutStore.getState().coords[connection.parent.model.id] || {
        x: 0,
        y: 0,
    };

    const hostScale = SCALE_LEVEL_CONFIG[connection.parent.model.scaleLevel].brickScale;
    const hostBounds = connection.parent.model.getConnectorCoords().inputs[connection.slotIndex];
    const hx = hostCoords.x + (hostBounds ? hostBounds.x * hostScale : 0);
    const hy = hostCoords.y + (hostBounds ? hostBounds.y * hostScale : 0);

    const draggedScale = SCALE_LEVEL_CONFIG[connection.child.model.scaleLevel].brickScale;
    const draggedBounds = connection.child.model.getConnectorCoords().output;
    const dx = draggedBounds ? draggedBounds.x * draggedScale : 0;
    const dy = draggedBounds ? draggedBounds.y * draggedScale : 0;

    const strokeWidthOffset = 2 * hostScale; // STROKE_WIDTH = 2
    // Abut strokes horizontally
    const snapX = hx - dx + strokeWidthOffset;
    const snapY = hy - dy;

    return {
        isValid: true,
        snapPosition: { x: snapX, y: snapY },
    };
}

function socketCentroid(
    parent: StatementConnection['parent'] | ArgumentConnection['parent'],
    bounds: Point | null | undefined,
): Point {
    const parentCoords = useBrickLayoutStore.getState().coords[parent.model.id] || { x: 0, y: 0 };
    const hostScale = SCALE_LEVEL_CONFIG[parent.model.scaleLevel].brickScale;
    return {
        x: parentCoords.x + (bounds ? bounds.x * hostScale : 0),
        y: parentCoords.y + (bounds ? bounds.y * hostScale : 0),
    };
}

/**
 * Analyzes the workspace to find the closest valid connection point for a dragged tower, falling
 * back to the closest blocked (occupied) socket so the hint overlay can render invalid feedback.
 *
 * @returns Metadata about the target connection, or null if nothing is close enough.
 */
export function resolveCandidateConnection(
    draggedTowerId: string,
    store: ReturnType<typeof useWorkspaceStore.getState>,
): {
    target: ActiveTargetMeta;
    isValid: boolean;
    snapPosition: Point | null;
} | null {
    const argumentParams = {
        draggedTowerId,
        space: store.argumentCollisionSpace,
        connectors: store.argumentConnectors,
        towers: store.towers,
    };
    const statementParams = {
        draggedTowerId,
        space: store.statementCollisionSpace,
        connectors: store.statementConnectors,
        towers: store.towers,
    };

    const argument = resolveArgumentConnection(argumentParams);
    const statement = resolveStatementConnection(statementParams);

    if (statement !== null && (argument === null || statement.distance < argument.distance)) {
        const preview = computeStatementPreview(statement, store);
        const bounds = statement.parent.model.getConnectorCoords()[statement.socket];
        return {
            target: {
                draggedTowerId,
                targetTowerId: statement.hostTowerId,
                targetBrickId: statement.parent.model.id,
                type: 'statement',
                distance: statement.distance,
                centroid: socketCentroid(statement.parent, bounds),
            },
            ...preview,
        };
    }

    if (argument !== null) {
        const preview = computeArgumentPreview(argument, store);
        const bounds = argument.parent.model.getConnectorCoords().inputs[argument.slotIndex];
        return {
            target: {
                draggedTowerId,
                targetTowerId: argument.hostTowerId,
                targetBrickId: argument.parent.model.id,
                type: 'argument',
                distance: argument.distance,
                centroid: socketCentroid(argument.parent, bounds),
            },
            ...preview,
        };
    }

    // Valid targets always win so a preview never shows red where a drop would still connect.
    const blockedStatement = resolveBlockedStatementConnection(statementParams);
    const blockedArgument = resolveBlockedArgumentConnection(argumentParams);

    if (
        blockedStatement !== null &&
        (blockedArgument === null || blockedStatement.distance < blockedArgument.distance)
    ) {
        const bounds = blockedStatement.parent.model.getConnectorCoords()[blockedStatement.socket];
        return {
            target: {
                draggedTowerId,
                targetTowerId: blockedStatement.hostTowerId,
                targetBrickId: blockedStatement.parent.model.id,
                type: 'statement',
                distance: blockedStatement.distance,
                centroid: socketCentroid(blockedStatement.parent, bounds),
            },
            isValid: false,
            snapPosition: null,
        };
    }

    if (blockedArgument !== null) {
        const bounds =
            blockedArgument.parent.model.getConnectorCoords().inputs[blockedArgument.slotIndex];
        return {
            target: {
                draggedTowerId,
                targetTowerId: blockedArgument.hostTowerId,
                targetBrickId: blockedArgument.parent.model.id,
                type: 'argument',
                distance: blockedArgument.distance,
                centroid: socketCentroid(blockedArgument.parent, bounds),
            },
            isValid: false,
            snapPosition: null,
        };
    }

    return null;
}
