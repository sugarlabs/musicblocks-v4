import Quadtree from 'quadtree-lib';

import type { Bounds } from '@/@types/common.types';

export type CollisionObjectShape = 'circle' | 'square';

export interface CollisionObject extends Bounds {
    id: number;
}

export interface CollisionSpaceOptions {
    shape: CollisionObjectShape;
    threshold: number;
}

/**
 * Base class for a spatial structure that tracks objects within a fixed-size area and reports
 * collisions between them. Concrete subclasses decide how objects are stored and queried (e.g. a
 * flat list scanned pairwise, or a quadtree). Each object carries its own size, so spaces can mix
 * differently sized objects; shape and overlap threshold remain space-wide, via `setOptions`.
 */
export abstract class CollisionSpace {
    protected _width: number;
    protected _height: number;
    protected _shape: CollisionObjectShape = 'circle';
    protected _threshold = 0.5;

    constructor(width: number, height: number) {
        this._width = width;
        this._height = height;
    }

    public setOptions(options: Partial<CollisionSpaceOptions>): void {
        if (options.shape !== undefined) this._shape = options.shape;
        if (options.threshold !== undefined) this._threshold = options.threshold;
    }

    public abstract createObjects(objects: CollisionObject[]): void;

    public abstract updateObjects(objects: CollisionObject[]): void;

    public abstract removeObjects(ids: number[]): void;

    /** Returns the ids of every object in the space currently colliding with `object`. */
    public abstract checkCollision(object: CollisionObject): number[];

    /** Clears the space and restores its configuration to the defaults. */
    public reset(): void {
        this._shape = 'circle';
        this._threshold = 0.5;
    }

    /** Shared by every strategy: whether two objects collide, given the current shape/threshold. */
    protected _collides(objA: CollisionObject, objB: CollisionObject): boolean {
        return this._shape === 'circle'
            ? this._collidesAsCircles(objA, objB)
            : this._collidesAsSquares(objA, objB);
    }

    // Distance between centres vs. the sum of radii, scaled by the threshold: at 0 any touch
    // counts, and near 1 the circles must nearly coincide. Guards against non-square objects
    // (w !== h) the same way the reference implementation does, by taking the smaller dimension.
    private _collidesAsCircles(objA: CollisionObject, objB: CollisionObject): boolean {
        const radiusA = Math.min(objA.w, objA.h) / 2;
        const radiusB = Math.min(objB.w, objB.h) / 2;
        const distance = Math.hypot(objA.x - objB.x, objA.y - objB.y);

        return distance < (radiusA + radiusB) * (1 - this._threshold);
    }

    // Overlap area of the two bounding boxes vs. the smaller object's full area, scaled by the
    // threshold: at 0 any overlap counts, at 1 only a full overlap does.
    private _collidesAsSquares(objA: CollisionObject, objB: CollisionObject): boolean {
        const overlapX =
            Math.min(objA.x + objA.w / 2, objB.x + objB.w / 2) -
            Math.max(objA.x - objA.w / 2, objB.x - objB.w / 2);
        const overlapY =
            Math.min(objA.y + objA.h / 2, objB.y + objB.h / 2) -
            Math.max(objA.y - objA.h / 2, objB.y - objB.h / 2);

        if (overlapX <= 0 || overlapY <= 0) return false;

        const smallerArea = Math.min(objA.w * objA.h, objB.w * objB.h);
        return overlapX * overlapY > smallerArea * this._threshold;
    }
}

// -- Brute Force ----------------------------------------------------------------------------------

/** Collision space that checks every object against every other object. */
export class BruteForceCollisionSpace extends CollisionSpace {
    private _objects: CollisionObject[] = [];

    public createObjects(objects: CollisionObject[]): void {
        for (const object of objects) {
            this._objects.push(object);
        }
    }

    public updateObjects(objects: CollisionObject[]): void {
        const positionById = new Map(objects.map((object) => [object.id, object]));

        this._objects = this._objects.map((object) => {
            const position = positionById.get(object.id);

            return position === undefined ? object : { ...object, x: position.x, y: position.y };
        });
    }

    public removeObjects(ids: number[]): void {
        const idsToRemove = new Set(ids);
        this._objects = this._objects.filter((object) => !idsToRemove.has(object.id));
    }

    public checkCollision(object: CollisionObject): number[] {
        // Excludes a same-id match, in case `object` is itself already tracked by the space.
        return this._objects
            .filter((other) => other.id !== object.id && this._collides(object, other))
            .map((other) => other.id);
    }

    public override reset(): void {
        super.reset();
        this._objects = [];
    }
}

// -- QuadTree -------------------------------------------------------------------------------------

// Leaves further split once they hold more than this many elements.
const QUADTREE_MAX_ELEMENTS = 4;

/**
 * Rectangle stored by quadtree-lib.
 * x and y represent the top-left corner for quadtree indexing, while
 * centerX and centerY preserve the original collision-object centre.
 */
type QuadtreeItem = Omit<CollisionObject, 'x' | 'y'> & {
    x: number;
    y: number;
    centerX: number;
    centerY: number;
    width: number;
    height: number;
};

/**
 * Converts a centre-based collision object into the top-left-based rectangle
 * used by quadtree-lib. The original centre is retained in centerX and centerY
 * so collision calculations can restore the original coordinates.
 */
function createQuadtreeItem(object: CollisionObject): QuadtreeItem {
    return {
        ...object,
        x: object.x - object.w / 2,
        y: object.y - object.h / 2,
        centerX: object.x,
        centerY: object.y,
        width: object.w,
        height: object.h,
    };
}

/**
 * Restores a quadtree item to centre-based collision coordinates.
 * The item's x and y are top-left indexing coordinates; centerX and centerY
 * retain the original collision-object centre.
 */
function toCollisionObject(item: QuadtreeItem): CollisionObject {
    return {
        id: item.id,
        x: item.centerX,
        y: item.centerY,
        w: item.w,
        h: item.h,
    };
}

/**
 * Collision space that indexes in-bounds objects in a quadtree
 * and stores out-of-bounds objects separately.
 */
export class QuadtreeCollisionSpace extends CollisionSpace {
    private _tree: Quadtree<QuadtreeItem>;
    private _itemsById = new Map<number, QuadtreeItem>();
    private _outOfBoundsItems = new Map<number, QuadtreeItem>();

    constructor(width: number, height: number) {
        super(width, height);
        this._tree = new Quadtree<QuadtreeItem>({
            width,
            height,
            maxElements: QUADTREE_MAX_ELEMENTS,
        });
    }

    /** Whether an item's complete bounding box fits inside the quadtree root. */
    private _isWithinBounds(item: QuadtreeItem): boolean {
        return (
            item.x >= 0 &&
            item.y >= 0 &&
            item.x + item.width <= this._width &&
            item.y + item.height <= this._height
        );
    }

    /** Adds an item to the appropriate storage based on its bounds. */
    private _storeItem(item: QuadtreeItem): void {
        if (this._isWithinBounds(item)) {
            this._tree.push(item);
            this._outOfBoundsItems.delete(item.id);
        } else {
            this._outOfBoundsItems.set(item.id, item);
        }
    }

    public createObjects(objects: CollisionObject[]): void {
        for (const object of objects) {
            const item = createQuadtreeItem(object);

            this._itemsById.set(item.id, item);
            this._storeItem(item);
        }
    }

    public updateObjects(objects: CollisionObject[]): void {
        for (const object of objects) {
            const item = this._itemsById.get(object.id);
            if (!item) continue;

            if (this._isWithinBounds(item)) {
                this._tree.remove(item);
            }
            this._outOfBoundsItems.delete(item.id);

            const updatedItem = createQuadtreeItem({
                ...toCollisionObject(item),
                x: object.x,
                y: object.y,
            });

            this._itemsById.set(object.id, updatedItem);
            this._storeItem(updatedItem);
        }
    }

    public removeObjects(ids: number[]): void {
        for (const id of ids) {
            const item = this._itemsById.get(id);
            if (!item) continue;

            if (this._isWithinBounds(item)) {
                this._tree.remove(item);
            }
            this._outOfBoundsItems.delete(id);
            this._itemsById.delete(id);
        }
    }

    public checkCollision(object: CollisionObject): number[] {
        const probe = createQuadtreeItem(object);

        // Out-of-bounds probes cannot reliably traverse the quadtree's child nodes.
        // Scan all tracked objects to avoid missing root-crossing collisions.
        if (!this._isWithinBounds(probe)) {
            return Array.from(this._itemsById.values())
                .filter(
                    (item) =>
                        item.id !== object.id && this._collides(object, toCollisionObject(item)),
                )
                .map((item) => item.id);
        }

        // Query in-bounds objects through the quadtree.
        const treeMatches = this._tree.colliding(
            probe,
            (a, b) => a.id !== b.id && this._collides(toCollisionObject(a), toCollisionObject(b)),
        );

        // Root-crossing objects are stored separately and must always be checked.
        const outOfBoundsMatches = Array.from(this._outOfBoundsItems.values()).filter(
            (item) => item.id !== object.id && this._collides(object, toCollisionObject(item)),
        );

        return [
            ...new Set([
                ...treeMatches.map((item) => item.id),
                ...outOfBoundsMatches.map((item) => item.id),
            ]),
        ];
    }

    public override reset(): void {
        super.reset();
        this._tree.clear();
        this._itemsById.clear();
        this._outOfBoundsItems.clear();
    }
}
