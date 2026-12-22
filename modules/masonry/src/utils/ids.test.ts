import { makeEmptyExpression, makeEmptyStatement, makeEmptyValue } from '@/mocks/tower';
import { useBrickLayoutStore } from '@/stores/brick';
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

    it.each(['detach', 'extract'])(
        'preserves links when ID generation fails during %s',
        (action) => {
            const store = useWorkspaceStore.getState();
            const root = makeEmptyStatement('root', 0);
            const child = makeEmptyStatement('child', 0, true);
            const nested = makeEmptyStatement('nested', 0);
            root.next = child;
            child.prev = root;
            child.nestedNext = nested;
            nested.prev = child;
            const position = { x: 0, y: 0 };
            store.createTower({ id: 'source', root, position });

            const uuid = vi.spyOn(crypto, 'randomUUID').mockImplementation(() => {
                throw new Error('UUID unavailable');
            });
            try {
                const move = () =>
                    action === 'detach'
                        ? store.detachBrickToNewTower('source', 'child', position)
                        : store.extractBrickToNewTower('child');
                expect(move).toThrow('UUID unavailable');
                expect(root.next).toBe(child);
                expect(child.prev).toBe(root);
                expect(child.nestedNext).toBe(nested);
                expect(nested.prev).toBe(child);
            } finally {
                uuid.mockRestore();
                useWorkspaceStore.setState(useWorkspaceStore.getInitialState(), true);
            }
        },
    );

    it.each(['expr', 'value'])('keeps %s visible until extraction succeeds', (id) => {
        const store = useWorkspaceStore.getState();
        const root = makeEmptyStatement('root', 1);
        const expr = makeEmptyExpression('expr', 1);
        const value = makeEmptyValue('value');
        root.args[0] = expr;
        expr.parent = root;
        expr.args[0] = value;
        value.parent = expr;
        store.createTower({ id: 'source', root, position: { x: 0, y: 0 } });
        const layout = useBrickLayoutStore.getState();
        layout.setPositioned({ expr: true, value: true });

        const uuid = vi.spyOn(crypto, 'randomUUID').mockImplementationOnce(() => {
            throw new Error('UUID unavailable');
        });
        try {
            expect(() => store.extractBrickToNewTower(id)).toThrow('UUID unavailable');
            expect(useBrickLayoutStore.getState().positioned).toMatchObject({
                expr: true,
                value: true,
            });

            expect(store.extractBrickToNewTower(id)).toBeTruthy();
            expect(useBrickLayoutStore.getState().positioned).toMatchObject({
                expr: id !== 'expr',
                value: false,
            });
        } finally {
            uuid.mockRestore();
            useBrickLayoutStore.setState(layout, true);
            useWorkspaceStore.setState(useWorkspaceStore.getInitialState(), true);
        }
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
