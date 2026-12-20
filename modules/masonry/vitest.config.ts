import type { UserConfig } from 'vite';

import { defineConfig, mergeConfig } from 'vitest/config';

import rootConfig from '../../vitest.config';
import baseConfig from './vite.config';

// Disable Node 25+ experimental webstorage so it does not shadow jsdom's localStorage with undefined.
const execArgv = process.allowedNodeEnvironmentFlags.has('--no-experimental-webstorage')
    ? ['--no-experimental-webstorage']
    : [];

export default mergeConfig(
    mergeConfig(rootConfig as UserConfig, baseConfig as UserConfig),
    defineConfig({
        test: {
            execArgv,
            projects: [
                {
                    extends: true,
                    test: {
                        name: 'unit',
                        include: ['src/**/*.spec.ts', 'src/**/*.test.ts'],
                        exclude: ['src/**/*.spec.tsx', 'src/**/*.test.tsx'],
                        environment: 'node',
                    },
                },
                {
                    extends: true,
                    test: {
                        name: 'dom',
                        include: ['src/**/*.spec.tsx', 'src/**/*.test.tsx'],
                        exclude: ['src/**/*.spec.ts', 'src/**/*.test.ts'],
                        environment: 'jsdom',
                        setupFiles: ['./vitest.setup.dom.ts'],
                    },
                },
            ],
        },
    }),
);
