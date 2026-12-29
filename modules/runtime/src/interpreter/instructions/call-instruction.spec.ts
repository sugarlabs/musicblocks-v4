import { describe, it, expect, vi } from 'vitest';
import { CallInstruction } from './call-instruction';
import { ExecutionContext } from '../execution-context';
import { IRProgram } from '../ir-program';
import { IRFunction } from '../ir-function';
import { IRBasicBlock } from '../ir-basic-block';
import { SymDeclareInstruction } from './sym-declare-instruction';
import { SymQueryInstruction } from './sym-query-instruction';

describe('CallInstruction', () => {
    describe('Host Function Calls', () => {
        it('should be instantiated correctly for host functions', () => {
            const instruction = new CallInstruction('console.log', ['"Hello"']);

            expect(instruction).toBeInstanceOf(CallInstruction);
            expect(instruction.functionName).toBe('console.log');
            expect(instruction.parameters).toEqual(['"Hello"']);
        });

        it('should execute console.log host function', () => {
            const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

            const instruction = new CallInstruction('console.log', ['"Hello"', '"World"']);
            const program = new IRProgram(new Map());
            const context = new ExecutionContext(program);

            // Set initial instruction pointer
            context.instructionPointer.instructionIndex = 0;

            instruction.execute(context);

            expect(consoleSpy).toHaveBeenCalledWith(
                'Call: console.log with args: ["Hello","World"]',
            );
            expect(context.instructionPointer.instructionIndex).toBe(1);

            consoleSpy.mockRestore();
        });

        it('should resolve variables from value store for host functions', () => {
            const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

            const instruction = new CallInstruction('console.log', ['myVar']);
            const program = new IRProgram(new Map());
            const context = new ExecutionContext(program);

            // Set a value in the value store
            context.valueStore.setValue('myVar', 'Hello from variable');

            instruction.execute(context);

            expect(consoleSpy).toHaveBeenCalledWith(
                'Call: console.log with args: ["Hello from variable"]',
            );

            consoleSpy.mockRestore();
        });
    });

    describe('Function Calls', () => {
        it('should be instantiated correctly for function calls', () => {
            const instruction = new CallInstruction('myFunction', ['param1']);

            expect(instruction).toBeInstanceOf(CallInstruction);
            expect(instruction.functionName).toBe('myFunction');
            expect(instruction.parameters).toEqual(['param1']);
        });

        it('should create stack frame and jump to function', () => {
            const functions = new Map();
            const targetFunction = new IRFunction('myFunction', [
                new IRBasicBlock('entry', [new SymDeclareInstruction('localVar')]),
            ]);
            functions.set('myFunction', targetFunction);

            const instruction = new CallInstruction('myFunction', []);
            const program = new IRProgram(functions);
            const context = new ExecutionContext(program);

            // Set initial state
            context.instructionPointer.functionName = 'main';
            context.instructionPointer.blockLabel = 'entry';
            context.instructionPointer.instructionIndex = 5;

            instruction.execute(context);

            // Check that call stack was updated
            expect(context.callStack.length).toBe(1);
            expect(context.callStack[0].functionName).toBe('myFunction');
            expect(context.callStack[0].returnAddress.functionName).toBe('main');
            expect(context.callStack[0].returnAddress.blockLabel).toBe('entry');
            expect(context.callStack[0].returnAddress.instructionIndex).toBe(5);

            // Check that instruction pointer was updated
            expect(context.instructionPointer.functionName).toBe('myFunction');
            expect(context.instructionPointer.blockLabel).toBe('entry');
            expect(context.instructionPointer.instructionIndex).toBe(0);
        });

        it('should pass parameters for function calls', () => {
            const functions = new Map();
            const targetFunction = new IRFunction(
                'testFunc',
                [new IRBasicBlock('entry', [new SymDeclareInstruction('localVar')])],
                ['param1', 'param2', 'param3'],
            );
            functions.set('testFunc', targetFunction);

            const instruction = new CallInstruction('testFunc', ['42', 'myVar', 'hello']);
            const program = new IRProgram(functions);
            const context = new ExecutionContext(program);

            // Set a variable value
            context.valueStore.setValue('myVar', 'from variable');

            // Set initial state
            context.instructionPointer.functionName = 'main';
            context.instructionPointer.blockLabel = 'start';
            context.instructionPointer.instructionIndex = 0;

            instruction.execute(context);

            // Check that stack frame was created
            expect(context.callStack.length).toBe(1);
            expect(context.callStack[0].functionName).toBe('testFunc');
            expect(context.callStack[0].localScope.lookup('param1')).not.toBeNull();
            expect(context.callStack[0].localScope.lookup('param2')).not.toBeNull();
            expect(context.callStack[0].localScope.lookup('param3')).not.toBeNull();

            new SymQueryInstruction('param1', 'result').execute(context);
            expect(context.valueStore.getValue('result')).toBe(42);
            new SymQueryInstruction('param2', 'result').execute(context);
            expect(context.valueStore.getValue('result')).toBe('from variable');
            new SymQueryInstruction('param3', 'result').execute(context);
            expect(context.valueStore.getValue('result')).toBe('hello');
        });

        it('should reject a call with the wrong number of arguments', () => {
            const targetFunction = new IRFunction('testFunc', [], ['param1']);
            const program = new IRProgram(new Map([['testFunc', targetFunction]]));
            const context = new ExecutionContext(program);

            expect(() => new CallInstruction('testFunc', []).execute(context)).toThrow(
                "Function 'testFunc' expects 1 argument(s), but received 0",
            );
            expect(context.callStack).toHaveLength(0);
        });
    });

    describe('Literal Parsing', () => {
        it('should parse numeric literals correctly', () => {
            const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

            const instruction = new CallInstruction('console.log', ['42', '-3.14']);
            const program = new IRProgram(new Map());
            const context = new ExecutionContext(program);

            instruction.execute(context);

            expect(consoleSpy).toHaveBeenCalledWith('Call: console.log with args: [42,-3.14]');

            consoleSpy.mockRestore();
        });

        it('should parse boolean literals correctly', () => {
            const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

            const instruction = new CallInstruction('console.log', ['true', 'false']);
            const program = new IRProgram(new Map());
            const context = new ExecutionContext(program);

            instruction.execute(context);

            expect(consoleSpy).toHaveBeenCalledWith('Call: console.log with args: [true,false]');

            consoleSpy.mockRestore();
        });

        it('should parse string literals correctly', () => {
            const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

            const instruction = new CallInstruction('console.log', ['"Hello"', "'World'"]);
            const program = new IRProgram(new Map());
            const context = new ExecutionContext(program);

            instruction.execute(context);

            expect(consoleSpy).toHaveBeenCalledWith(
                'Call: console.log with args: ["Hello","World"]',
            );

            consoleSpy.mockRestore();
        });
    });
});
