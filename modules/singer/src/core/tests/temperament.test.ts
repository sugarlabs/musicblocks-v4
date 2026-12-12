/*
 * Copyright (c) 2021, Walter Bender. All rights reserved.
 * Copyright (c) 2021, Kumar Saurabh Raj. All rights reserved.
 * Copyright (c) 2021, Anindya Kundu. All rights reserved.
 *
 * Licensed under the AGPL-3.0 License.
 */

import Temperament from '../temperament';
import { PitchTuple } from '../../@types/temperament';
import { InvalidArgumentError } from '../errors';

describe('class Temperament', () => {
    describe('Temperament generation', () => {
        test("Generate 'equal 12' temperament instance and verify members", () => {
            const t = new Temperament();
            expect(t.name).toBe('equal');

            t.baseFrequency = Temperament.C0;
            expect(t.baseFrequency).toBe(Temperament.C0);
            expect(t.numberOfOctaves).toBe(8);

            const f: number[] = t.freqs;
            expect(Number(f[21].toFixed(2))).toBe(55.0);
            expect(t.noteNames.length).toBe(12);
        });

        test("Generate 'equal 1' temperament instance when negative number of octaves is provided, and verify the numbers", () => {
            const t = new Temperament();
            t.generateEqualTemperament(-2);
            expect(t.numberOfSemitonesInOctave).toBe(1);
            expect(t.numberOfNotesInTemperament).toBe(1);
        });

        test("Generate 'third comma meantone' temperament instance and verify frequencies", () => {
            const t = new Temperament('third comma meantone');
            const f: number[] = t.freqs;
            expect(Number(f[21].toFixed(2))).toBe(35.18);
            expect(t.noteNames.length).toBe(19);
        });

        test("Generate 'pythagorean' temperament instance and verify frequencies", () => {
            const t = new Temperament('pythagorean');
            const f: number[] = t.freqs;
            expect(Number(f[21].toFixed(2))).toBe(55.19); // A1
            expect(t.noteNames.length).toBe(12);
        });

        test("Generate 'just intonation' temperament instance and verify frequencies", () => {
            const t = new Temperament('just intonation');
            const f: number[] = t.freqs;
            expect(Number(f[9].toFixed(2))).toBe(27.25); // A0
            expect(t.noteNames.length).toBe(12);
        });

        test("Use 5-limit ratios for 'just intonation' tritone and minor 7th", () => {
            const ratios: { [key: string]: number } = Temperament['JUST_INTONATION_RATIOS'];
            expect(ratios['augmented 4']).toBe(45 / 32);
            expect(ratios['diminished 5']).toBe(45 / 32);
            expect(ratios['augmented 6']).toBe(9 / 5);
            expect(ratios['minor 7']).toBe(9 / 5);

            const t = new Temperament('just intonation');
            const f: number[] = t.freqs;
            expect(f[6] / f[0]).toBeCloseTo(45 / 32, 10); // diminished 5
            expect(f[10] / f[0]).toBeCloseTo(9 / 5, 10); // minor 7
        });

        test("Generate 'quarter comma meantone' temperament instance and verify frequencies", () => {
            const t = new Temperament('quarter comma meantone');
            const f: number[] = t.freqs;
            expect(Number(f[36].toFixed(2))).toBe(55.79); // A1
            expect(t.noteNames.length).toBe(21);
        });

        test("Four fifths make a pure major third in 'quarter comma meantone'", () => {
            const t = new Temperament('quarter comma meantone');
            const f: number[] = t.freqs;
            const fifth = f[12] / f[0];
            expect(fifth ** 4 / 4).toBeCloseTo(5 / 4, 5);
            expect(f[6] / f[0]).toBeCloseTo(5 / 4, 6);
        });

        test("'quarter comma meantone' ratios match v3", () => {
            const t = new Temperament('quarter comma meantone');
            const f: number[] = t.freqs;
            // From "1/4 comma meantone" in js/utils/musicutils-temperament.js (v3)
            const v3Ratios = [
                1,
                1.044907,
                1.069984,
                1.118034,
                1.168241,
                1.196279,
                5 / 4,
                32 / 25,
                1.306133,
                1.337481,
                1.397542,
                1.431084,
                1.495349,
                25 / 16,
                8 / 5,
                1.671851,
                1.746928,
                1.788854,
                1.869186,
                1.914046,
                125 / 64,
            ];
            v3Ratios.forEach((ratio, i) => {
                expect(f[i] / f[0]).toBeCloseTo(ratio, 6);
            });
        });

        test("Generate 'equal 24' temperament instance and verify frequencies", () => {
            const t = new Temperament();
            t.generateEqualTemperament(24);
            const f: number[] = t.freqs;
            expect(Number(f[42].toFixed(2))).toBe(55.0); // A1
            expect(t.noteNames.length).toBe(24);
        });

        test('Throw InvalidArgumentError when an unknown temperament name is provided', () => {
            expect(() => new Temperament('Invalid')).toThrow(InvalidArgumentError);
            expect(() => new Temperament('')).toThrow(InvalidArgumentError);
            expect(() => new Temperament('equal99')).toThrow(InvalidArgumentError);
            expect(() => new Temperament('toString')).toThrow(InvalidArgumentError);

            const t = new Temperament('just intonation');
            const prevFreqs = [...t.freqs];
            expect(() => t.generate('unknown')).toThrow(InvalidArgumentError);
            expect(t.name).toBe('just intonation');
            expect(t.freqs).toStrictEqual(prevFreqs);
        });

        test('Calling tune after generateEqualTemperament does not throw on internal name', () => {
            const t = new Temperament();
            t.generateEqualTemperament(24);
            expect(() => t.tune('c', 0, 20)).not.toThrow();
        });

        test.each([
            ['equal5', 5],
            ['equal7', 7],
            ['equal17', 17],
            ['equal19', 19],
            ['equal31', 31],
        ])("Accept v3 equal temperament name '%s' (%i steps)", (name, steps) => {
            const t = new Temperament(name);
            expect(t.numberOfSemitonesInOctave).toBe(steps);
            expect(t.noteNames.length).toBe(steps);
            expect(t.freqs[steps] / t.freqs[0]).toBeCloseTo(2, 10);

            const roundTripped = new Temperament(t.name);
            expect(roundTripped.name).toBe(t.name);
            expect(roundTripped.freqs).toStrictEqual(t.freqs);
        });

        test("Accept v3 capitalized 'Pythagorean' temperament name", () => {
            const v3 = new Temperament('Pythagorean');
            const v4 = new Temperament('pythagorean');
            expect(v3.freqs).toStrictEqual(v4.freqs);
            expect(v3.noteNames).toStrictEqual(v4.noteNames);
        });

        test("Accept v3 '1/3 comma meantone' temperament name", () => {
            const v3 = new Temperament('1/3 comma meantone');
            const v4 = new Temperament('third comma meantone');
            expect(v3.freqs).toStrictEqual(v4.freqs);
            expect(v3.noteNames.length).toBe(19);
        });

        test("Accept v3 '1/4 comma meantone' temperament name", () => {
            const v3 = new Temperament('1/4 comma meantone');
            const v4 = new Temperament('quarter comma meantone');
            expect(v3.freqs).toStrictEqual(v4.freqs);
            expect(v3.noteNames.length).toBe(21);
        });

        test('Generate custom temperament instance and verify frequencies', () => {
            const t = new Temperament();
            const intervals: string[] = ['perfect 1', 'perfect 8'];
            const ratios: { [key: string]: number } = {
                'perfect 1': Math.pow(2, 1 / 12),
                'perfect 8': 2,
            };
            const name = 'custom';
            t.generateCustom(intervals, ratios, name);
            expect(t.name).toBe('custom');
            expect(t.numberOfSemitonesInOctave).toBe(2);
            expect(t.numberOfNotesInTemperament).toBe(9);
        });
    });

    describe('Tuning', () => {
        const t = new Temperament();

        test('Tune A4 to 440 Hz and expect 58th frequency to be 440Hz C0 (1st) to be 16.35 Hz', () => {
            t.tune('a', 4, 440.0);
            expect(Number(t.freqs[57].toFixed(2))).toBe(440.0);
            expect(Number(t.baseFrequency.toFixed(2))).toBe(16.35);
        });

        test('Tune A4 to 441 Hz and expect C0 to be 16.39 Hz', () => {
            t.tune('a', 4, 441.0);
            expect(Number(t.baseFrequency.toFixed(2))).toBe(16.39);
            expect(Number(t.freqs[57].toFixed(2))).toBe(441.0);
        });

        test('Tune gb4 to 441 Hz and expect C0 to be 19.49 Hz', () => {
            t.tune('gb', 4, 441.0);
            expect(Number(t.baseFrequency.toFixed(2))).toBe(19.49);
            expect(Number(t.freqs[57].toFixed(2))).toBe(524.44);
        });

        test('Tune z4 to 441 Hx and except a pitch not found error', () => {
            expect(() => {
                t.tune('z', 4, 441.0);
            }).toThrowError("Pitch 'z' not found.");
        });
    });

    describe('Nearest Frequency Index', () => {
        const t = new Temperament();

        test('Expect the index of the frequency nearest to the target frequency i.e 440 Hz to be 57', () => {
            const num: number = t.getNearestFreqIndex(440);
            expect(num).toBe(57);
        });

        test('Expect the PitchTuple of the frequency 440 to be ["n9", 4, 0]', () => {
            const pt: PitchTuple = t.frequencyToPitchOctaveCents(440);
            expect(pt[0]).toBe('n9');
            expect(pt[1]).toBe(4);
            expect(pt[2]).toBe(0);
        });

        test('Expect the PitchTuple of the frequency 441 to be ["n9", 4, 10]', () => {
            const pt: PitchTuple = t.frequencyToPitchOctaveCents(442);
            expect(pt[0]).toBe('n9');
            expect(pt[1]).toBe(4);
            expect(pt[2]).toBe(8);
        });

        test('Expect the PitchTuple of the frequency 439 to be ["n8", 4, 90]', () => {
            const pt: PitchTuple = t.frequencyToPitchOctaveCents(439);
            expect(pt[0]).toBe('n8');
            expect(pt[1]).toBe(4);
            expect(pt[2]).toBe(96);
        });
    });

    describe('Modal Index', () => {
        const t = new Temperament();

        test("Expect index 4 associated with a generic note name 'n4'", () => {
            const num: number = t.getModalIndex('n4');
            expect(num).toBe(4);
        });

        test("Expect index -1 when a generic note name is 'a' (invalid)", () => {
            const num: number = t.getModalIndex('a');
            expect(num).toBe(-1);
        });
    });

    describe('Note Name', () => {
        const t = new Temperament();

        test("Expect generic note name 'n2' associated with an index of 2", () => {
            const str: string = t.getNoteName(2);
            expect(str).toBe('n2');
        });
    });

    describe('Frequency by Index', () => {
        const t = new Temperament();

        test('Expect frequency of index 0 into the frequency list to be 16.3516', () => {
            const num: number = t.getFreqByIndex(0);
            expect(num).toBe(16.3516);
        });

        test('Expect frequency of index 20 into the frequency list to be 51.91309408272643', () => {
            const num: number = t.getFreqByIndex(20);
            expect(num).toBeCloseTo(51.91309408272643, 10);
        });
    });

    describe('Frequency from Modal Index and Octave', () => {
        const t = new Temperament();

        test('Expect frequency ~ 73.42 Hz when modal index is 2 and octave is 2', () => {
            const num: number = t.getFreqByModalIndexAndOctave(2, 2);
            expect(Math.round(num * 100) / 100).toBe(73.42);
        });
        test('Expect frequency ~ 16.35 Hz when modal index is 2 and octave is -1', () => {
            const num: number = t.getFreqByModalIndexAndOctave(2, -1);
            expect(Math.round(num * 100) / 100).toBe(16.35);
        });

        test('Expect frequency ~ 2637.02 Hz when modal index is 20 and octave is 100', () => {
            const num: number = t.getFreqByModalIndexAndOctave(20, 100);
            expect(Math.round(num * 100) / 100).toBe(2637.02);
        });
    });

    describe('Generic Note Name and Octave from Frequency Index', () => {
        const t = new Temperament();

        test("Expect generic note name 'n10' and octave 0 from frequency index 10", () => {
            const tuple: [string, number] = t.getGenericNoteNameAndOctaveByFreqIndex(10);
            expect(tuple).toStrictEqual(['n10', 0]);
        });
    });

    describe('Frequency from Generic Note Name and Octave', () => {
        const t = new Temperament();

        test("Expect frequency 16.3516 Hz when generic note name is 'n0' and octave is 0", () => {
            const num: number = t.getFreqByGenericNoteNameAndOctave('n0', 0);
            expect(num).toBe(16.3516);
        });

        test("Expect error when generic note name is 'a' (invalid)", () => {
            expect(() => {
                t.getFreqByGenericNoteNameAndOctave('a', 0);
            }).toThrowError("Note 'a' not found in generic note names.");
        });

        test("Expect frequency 442 Hz when generic note name is 'n9', octave is 4, cents is 8 ", () => {
            const num: number = t.getFreqByGenericPitchNameOctaveCents(['n9', 4, 8]);
            expect(num.toFixed(0)).toBe('442');
        });

        test('Expect error when cents is -200 (invalid) ', () => {
            expect(() => {
                t.getFreqByGenericPitchNameOctaveCents(['n9', 4, -200]);
            }).toThrowError('cents < -100 || cents > 100');
        });

        const jit = new Temperament('just intonation');
        test("Expect frequency 426 Hz when pitch is ['n9', 4, 0] ", () => {
            const num: number = jit.getFreqByGenericPitchNameOctaveCents(['n9', 4, 0]);
            expect(num.toFixed(0)).toBe('426');
        });

        test("Expect frequency 429 Hz when pitch is ['n9', 4, 10] ", () => {
            const num: number = jit.getFreqByGenericPitchNameOctaveCents(['n9', 4, 10]);
            expect(num.toFixed(0)).toBe('429');
        });

        test("Expect -100 cents on 'n9' to be the frequency of 'n8' in just intonation", () => {
            const num: number = jit.getFreqByGenericPitchNameOctaveCents(['n9', 4, -100]);
            expect(num).toBeCloseTo(jit.getFreqByGenericNoteNameAndOctave('n8', 4), 6);
        });

        test("Expect -50 cents on 'n9' to lie halfway between 'n8' and 'n9' in just intonation", () => {
            const num: number = jit.getFreqByGenericPitchNameOctaveCents(['n9', 4, -50]);
            const below = jit.getFreqByGenericNoteNameAndOctave('n8', 4);
            const note = jit.getFreqByGenericNoteNameAndOctave('n9', 4);
            expect(num).toBeCloseTo((below + note) / 2, 6);
        });
    });

    describe('Frequency Index from Generic Note Name and Octave', () => {
        const t = new Temperament();

        test("Expect frequency index 22 when generic note name is 'n10' and octave is 1", () => {
            const num: number = t.getFreqIndexByGenericNoteNameAndOctave('n10', 1);
            expect(num).toBe(22);
        });

        test("Expect frequency index 0 when generic note name is 'n10' and octave is -1", () => {
            const num: number = t.getFreqIndexByGenericNoteNameAndOctave('n10', -1);
            expect(num).toBe(0);
        });

        test("Expect frequency index 88 when generic note name is 'n10' octave is 100", () => {
            const num: number = t.getFreqIndexByGenericNoteNameAndOctave('n10', 100);
            expect(num).toBe(88);
        });

        test("Get error when generic note name is 'a' and octave is 2 (invalid)", () => {
            expect(() => {
                t.getFreqIndexByGenericNoteNameAndOctave('a', 2);
            }).toThrowError("Note 'a' not found in generic note names.");
        });
    });

    describe('Modal Index and Octave from Frequency Index', () => {
        const t = new Temperament();

        test('Expect modal index 2 and octave 0 from frequency index 2', () => {
            const tuple: [number, number] = t.getModalIndexAndOctaveFromFreqIndex(2);
            expect(tuple).toStrictEqual([2, 0]);
        });
    });
});
