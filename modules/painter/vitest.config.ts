import type { UserConfig } from 'vite';

import { defineConfig, mergeConfig } from 'vitest/config';

import rootConfig from '../../vitest.config';

export default mergeConfig(
    rootConfig as UserConfig,
    defineConfig({
        test: {
            environment: 'jsdom',
            setupFiles: ['./vitest.setup.dom.ts'],
            include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
        },
    }),
);
