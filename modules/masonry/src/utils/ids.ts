/** Creates an ID for a new tower, including copies of imported towers. */
export function makeTowerId(): string {
    return `tower-${crypto.randomUUID()}`;
}

let nextCollisionId = 1;

/** Allocates numeric IDs from one sequence shared by both connector spaces. */
export function makeCollisionId(): number {
    return nextCollisionId++;
}
