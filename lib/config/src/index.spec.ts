import type { IComponent } from '#/@types/components';

import { ElementValueNumber, getSpecificationSnapshot } from '@sugarlabs/mb4-module-engine.old';

import { importComponent, registerElements } from './index';

test('registerElements keeps the group and category of each element', async () => {
    const element = { label: 'test', type: 'Data', prototype: ElementValueNumber } as const;
    const component: IComponent = {
        mount: async () => {},
        setup: async () => {},
        injected: {},
        elements: {
            'test-move': { ...element, classification: { group: 'Art', category: 'Graphics' } },
            'test-color': { ...element, classification: { group: 'Art', category: 'Pen' } },
        },
    };

    await importComponent('painter', async () => component);
    registerElements([{ id: 'painter', filter: true }]);

    const snapshot = getSpecificationSnapshot();
    expect(snapshot['test-move'].classification).toEqual({ group: 'Art', category: 'Graphics' });
    expect(snapshot['test-color'].classification).toEqual({ group: 'Art', category: 'Pen' });
});
