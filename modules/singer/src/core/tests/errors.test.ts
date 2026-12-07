/*
 * Copyright (c) 2026 Sugar Labs.
 *
 * Licensed under the AGPL-3.0 License.
 */

import {
    InvalidArgumentDefaultError,
    InvalidArgumentError,
    ItemNotFoundDefaultError,
    ItemNotFoundError,
} from '../errors';

describe('Singer custom errors', () => {
    test('ItemNotFoundError sets name, message, and Error prototype chain', () => {
        const error = new ItemNotFoundError('Scale not found');

        expect(error).toBeInstanceOf(Error);
        expect(error).toBeInstanceOf(ItemNotFoundError);
        expect(error.name).toBe('ItemNotFoundError');
        expect(error.message).toBe('Scale not found');
    });

    test('ItemNotFoundDefaultError bundles defaultValue alongside name and message', () => {
        const fallback = ['C4', 'D4', 'E4'];
        const error = new ItemNotFoundDefaultError('Scale missing, using default', fallback);

        expect(error).toBeInstanceOf(Error);
        expect(error).toBeInstanceOf(ItemNotFoundDefaultError);
        expect(error.name).toBe('ItemNotFoundError');
        expect(error.message).toBe('Scale missing, using default');
        expect(error.defaultValue).toEqual(fallback);
    });

    test('InvalidArgumentError sets name, message, and Error prototype chain', () => {
        const error = new InvalidArgumentError('Invalid pitch value');

        expect(error).toBeInstanceOf(Error);
        expect(error).toBeInstanceOf(InvalidArgumentError);
        expect(error.name).toBe('InvalidArgumentError');
        expect(error.message).toBe('Invalid pitch value');
    });

    test('InvalidArgumentDefaultError bundles defaultValue alongside name and message', () => {
        const error = new InvalidArgumentDefaultError('Invalid volume, using default', 50);

        expect(error).toBeInstanceOf(Error);
        expect(error).toBeInstanceOf(InvalidArgumentDefaultError);
        expect(error.name).toBe('InvalidArgumentError');
        expect(error.message).toBe('Invalid volume, using default');
        expect(error.defaultValue).toBe(50);
    });
});
