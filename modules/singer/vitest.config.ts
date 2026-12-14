import type { UserConfig } from 'vite';

import { defineConfig, mergeConfig } from 'vitest/config';

import rootConfig from '../../vitest.config';

// Fail the coverage run when singer's coverage drops below these numbers, which are set just
// under the coverage when they were added.
export default mergeConfig(
    rootConfig as UserConfig,
    defineConfig({
        test: {
            coverage: {
                thresholds: {
                    statements: 70,
                    lines: 70,
                    branches: 65,
                    functions: 65,
                },
            },
        },
    }),
);
