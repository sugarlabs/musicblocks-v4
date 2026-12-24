import { describe, it, expect } from 'vitest';
import { SymbolManager } from './symbol-manager';
import { ThreadManager } from './thread';
import { SymbolType, DataType } from '../../@types/symbol-types';

describe('SymbolResolver lexical scope behavior', () => {
    it('does not expose an outer value when an inner scope redeclares the name', () => {
        const threads = new ThreadManager<Record<string, any>>({});
        const manager = new SymbolManager<Record<string, any>>(threads.createThread());

        manager.declare('score', SymbolType.USER_VARIABLE, DataType.NUMBER, 42);

        expect(manager.symbolResolver.resolveValue('score')).toBe(42);

        manager.pushScope();
        manager.declare('score', SymbolType.USER_VARIABLE, DataType.NUMBER);

        expect(manager.symbolResolver.resolveValue('score')).toBeUndefined();
    });

    it('restores the outer value after an inner scope is popped', () => {
        const threads = new ThreadManager<Record<string, any>>({});
        const manager = new SymbolManager<Record<string, any>>(threads.createThread());

        manager.declare('score', SymbolType.USER_VARIABLE, DataType.NUMBER, 42);

        manager.pushScope();
        manager.declare('score', SymbolType.USER_VARIABLE, DataType.NUMBER, 99);

        expect(manager.symbolResolver.resolveValue('score')).toBe(99);

        manager.popScope();

        expect(manager.symbolResolver.resolveValue('score')).toBe(42);
    });

    it('updates an outer variable when assigned from an inner scope', () => {
        const threads = new ThreadManager<Record<string, any>>({});
        const manager = new SymbolManager<Record<string, any>>(threads.createThread());

        manager.declare('score', SymbolType.USER_VARIABLE, DataType.NUMBER, 42);

        manager.pushScope();
        manager.symbolResolver.setValue('score', 99);

        expect(manager.symbolResolver.resolveValue('score')).toBe(99);

        manager.popScope();

        expect(manager.symbolResolver.resolveValue('score')).toBe(99);
    });
});
