import { makeEmptyStatement } from '@/mocks/tower';
import { useWorkspaceStore } from '@/stores/workspace';
import { extractArgumentConnectors } from './argument-collision';
import { extractStatementConnectors } from './statement-collision';

describe('Masonry identifiers', () => {
    it('keeps statement and argument connector IDs distinct within a tower', () => {
        const root = makeEmptyStatement('root', 2);
        const statements = extractStatementConnectors('tower', root);
        const args = extractArgumentConnectors('tower', root);
        expect(statements.length).toBeGreaterThan(0);
        expect(args.length).toBeGreaterThan(0);

        const ids = [...statements, ...args].map(({ object }) => object.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('keeps both detached towers even when time and Math.random repeat', () => {
        const store = useWorkspaceStore.getState();
        const position = { x: 0, y: 0 };
        const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
        const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
        try {
            for (const id of ['a', 'b']) {
                const root = makeEmptyStatement(id, 0);
                root.next = makeEmptyStatement(id + '-child', 0);
                root.next.prev = root;
                store.createTower({ id, root, position });
                store.detachBrickToNewTower(id, root.next.model.id, position);
            }
            const towers = Object.values(useWorkspaceStore.getState().towers);
            expect(towers.map(({ root }) => root.model.id)).toEqual(
                expect.arrayContaining(['a-child', 'b-child']),
            );
        } finally {
            now.mockRestore();
            random.mockRestore();
            useWorkspaceStore.setState(useWorkspaceStore.getInitialState(), true);
        }
    });
});
