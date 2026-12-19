import { describe, it, expect } from 'vitest';
import { DataType, SymbolType } from '../../@types/symbol-types';
import { SymbolResolver } from './symbol-resolver';
import { SymbolTable } from './symbol-table';
import { ThreadManager } from './thread';

describe('SymbolResolver.resolveMemberValue', () => {
    it('returns own properties and ignores inherited prototype keys for OBJECT symbols', () => {
        const symbolTable = new SymbolTable();
        symbolTable.declare('obj', SymbolType.USER_VARIABLE, DataType.OBJECT);

        const thread = new ThreadManager<Record<string, unknown>>({
            obj: { a: 1, b: 'two' },
        }).createThread();
        const resolver = new SymbolResolver<Record<string, unknown>>(symbolTable, thread);

        expect(resolver.resolveMemberValue('obj', 'a')).toBe(1);
        expect(resolver.resolveMemberValue('obj', 'b')).toBe('two');
        expect(resolver.resolveMemberValue('obj', 'toString')).toBeUndefined();
        expect(resolver.resolveMemberValue('obj', 'constructor')).toBeUndefined();
        expect(resolver.resolveMemberValue('obj', 'hasOwnProperty')).toBeUndefined();
    });

    it('returns own properties and ignores inherited prototype keys for DICTIONARY symbols', () => {
        const symbolTable = new SymbolTable();
        symbolTable.declare('dict', SymbolType.USER_VARIABLE, DataType.DICTIONARY, {
            metadata: {
                dictionaryMetadata: {
                    keyType: DataType.STRING,
                    valueType: DataType.NUMBER,
                    allowDynamicKeys: true,
                },
            },
        });

        const thread = new ThreadManager<Record<string, unknown>>({
            dict: { count: 42 },
        }).createThread();
        const resolver = new SymbolResolver<Record<string, unknown>>(symbolTable, thread);

        expect(resolver.resolveMemberValue('dict', 'count')).toBe(42);
        expect(resolver.resolveMemberValue('dict', 'toString')).toBeUndefined();
        expect(resolver.resolveMemberValue('dict', 'constructor')).toBeUndefined();
    });
});
