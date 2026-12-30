/*
 * Copyright (c) 2021, Walter Bender. All rights reserved.
 * Copyright (c) 2021, Kumar Saurabh Raj. All rights reserved.
 * Copyright (c) 2021, Anindya Kundu. All rights reserved.
 *
 * Licensed under the AGPL-3.0 License.
 */

import Temperament from '../temperament';
import KeySignature from '../keySignature';
import { PitchTuple } from '../../@types/temperament';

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
            expect(t.numberOfNotesInTemperament).toBe(8 + 1); // one C per octave, C0 to C8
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
            expect(Number(f[36].toFixed(2))).toBe(54.67); // A1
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

        test("Generate 'equal 24' temperament instance when 'Invalid' temperament is provided and verify frequencies", () => {
            const t = new Temperament('Invalid');
            t.generateEqualTemperament(24);
            const f: number[] = t.freqs;
            expect(Number(f[42].toFixed(2))).toBe(55.0); // A1
            expect(t.noteNames.length).toBe(24);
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

    describe('Tuning temperaments that are not 12 notes', () => {
        /** Each frequency divided by the first one: tuning should not change these. */
        const shape = (t: Temperament): number[] => t.freqs.map((freq) => freq / t.freqs[0]);

        const expectSameShape = (before: number[], after: number[]) => {
            expect(after.length).toBe(before.length);
            after.forEach((ratio, i) => expect(ratio).toBeCloseTo(before[i], 9));
        };

        test('19 equal keeps its 19 notes and A4 lands on 440 Hz', () => {
            const t = new Temperament();
            t.generateEqualTemperament(19);
            const before = shape(t);

            t.tune('a', 4, 440);
            expect(t.numberOfSemitonesInOctave).toBe(19);
            // A is step 14 of 19, as in Music Blocks v3.
            expect(t.freqs[4 * 19 + 14]).toBeCloseTo(440, 9);
            expectSameShape(before, shape(t));
        });

        test('quarter comma meantone tunes A4 on its major 6', () => {
            const t = new Temperament('quarter comma meantone');
            const before = shape(t);

            t.tune('a', 4, 440);
            expect(t.numberOfSemitonesInOctave).toBe(21);
            expect(t.freqs[4 * 21 + 15]).toBeCloseTo(440, 9);
            expectSameShape(before, shape(t));
        });

        test('third comma meantone tunes A4 on its major 6, E# and B# on their shared ratios', () => {
            const t = new Temperament('third comma meantone');
            const before = shape(t);

            t.tune('a', 4, 440);
            expect(t.numberOfSemitonesInOctave).toBe(19);
            expect(t.freqs[4 * 19 + 14]).toBeCloseTo(440, 9);
            expectSameShape(before, shape(t));

            // E# shares the ratio of the diminished 4 (step 7), B# that of the diminished 8 (18).
            t.tune('e#', 4, 330);
            expect(t.freqs[4 * 19 + 7]).toBeCloseTo(330, 9);
            t.tune('b#', 4, 500);
            expect(t.freqs[4 * 19 + 18]).toBeCloseTo(500, 9);
        });

        test('Cb4 is counted from the octave below and B#4 from its own octave', () => {
            const t = new Temperament();

            // Cb4 sounds as B3 and B#4 as C5.
            t.tune('cb', 4, 250);
            expect(t.freqs[4 * 12 - 1]).toBeCloseTo(250, 9);

            t.tune('b#', 4, 520);
            expect(t.freqs[5 * 12]).toBeCloseTo(520, 9);
        });

        test('21-note layouts tune the step KeySignature plays for each name', () => {
            const ks = new KeySignature('major', 'c', 21);
            const quarterComma = new Temperament('quarter comma meantone');
            const equal21 = new Temperament();
            equal21.generateEqualTemperament(21);

            for (const t of [quarterComma, equal21]) {
                for (const pitch of ['a', 'e#', 'fb', 'b#', 'cb']) {
                    t.tune(pitch, 4, 300);
                    const step = t.getModalIndex(ks.convertToGenericNoteName(pitch));
                    expect(t.freqs[4 * 21 + step]).toBeCloseTo(300, 9);
                }
            }
        });

        test('an equal temperament made after a meantone uses its own steps', () => {
            const t = new Temperament('third comma meantone');
            t.generateEqualTemperament(19);

            t.tune('e#', 4, 330);
            // round(5 * 19 / 12) = 8, not the meantone's diminished 4 at 7.
            expect(t.freqs[4 * 19 + 8]).toBeCloseTo(330, 9);
        });

        test('the base frequency matches the tuned table even after it was set directly', () => {
            const t = new Temperament();
            t.baseFrequency = 440;

            t.tune('a', 4, 440);
            expect(t.freqs[57]).toBeCloseTo(440, 9);
            expect(t.baseFrequency).toBe(t.freqs[0]);
        });

        test('a pitch past the end of the table can still be tuned', () => {
            // A7 is entry 93, past the end of the default table.
            const t = new Temperament();
            t.tune('a', 7, 3520);
            expect(t.freqs[4 * 12 + 9]).toBeCloseTo(440, 9);
        });

        test('an unknown pitch or a bad frequency or octave is rejected', () => {
            const t = new Temperament('quarter comma meantone');
            expect(() => t.tune('a', 4, 0)).toThrowError('frequency must be a positive number');
            expect(() => t.tune('a', NaN, 440)).toThrowError('octave must be a finite number');
            expect(() => t.tune('constructor', 4, 440)).toThrowError(
                "Pitch 'constructor' not found.",
            );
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

        test('Expect frequency ~ 4186.01 Hz (C8) when modal index is 20 and octave is 100', () => {
            const num: number = t.getFreqByModalIndexAndOctave(20, 100);
            expect(Math.round(num * 100) / 100).toBe(4186.01);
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
        test("Expect frequency 436 Hz when pitch is ['n9', 4, 0] ", () => {
            const num: number = jit.getFreqByGenericPitchNameOctaveCents(['n9', 4, 0]);
            expect(num.toFixed(0)).toBe('436');
        });

        test("Expect frequency 439 Hz when pitch is ['n9', 4, 10] ", () => {
            const num: number = jit.getFreqByGenericPitchNameOctaveCents(['n9', 4, 10]);
            expect(num.toFixed(0)).toBe('439');
        });

        test.each([
            ['just intonation', 25],
            ['just intonation', -50],
            ['quarter comma meantone', 25],
            ['quarter comma meantone', -50],
            ['third comma meantone', 25],
            ['third comma meantone', -50],
        ])(
            'Expect %s with %i cents to apply exact 2^(cents/1200) factor',
            (temperamentName, cents) => {
                const temp = new Temperament(temperamentName);
                const base = temp.getFreqByGenericNoteNameAndOctave('n9', 4);
                expect(temp.getFreqByGenericPitchNameOctaveCents(['n9', 4, cents])).toBeCloseTo(
                    base * Math.pow(2, cents / 1200),
                    6,
                );
            },
        );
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

        test("Expect frequency index 96 when generic note name is 'n10' octave is 100", () => {
            const num: number = t.getFreqIndexByGenericNoteNameAndOctave('n10', 100);
            expect(num).toBe(96);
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

    describe('Octave range', () => {
        test('the table runs from C0 to C8 with every note of every octave', () => {
            const t = new Temperament();
            expect(t.numberOfNotesInTemperament).toBe(8 * 12 + 1);
            expect(Number(t.freqs[0].toFixed(2))).toBe(16.35); // C0
            expect(Number(t.freqs[t.freqs.length - 1].toFixed(2))).toBe(4186.01); // C8
        });

        test('a note above E7 resolves to its own frequency instead of E7', () => {
            const t = new Temperament();
            const e7: number = t.getFreqByGenericNoteNameAndOctave('n4', 7);
            const c8: number = t.getFreqByGenericNoteNameAndOctave('n0', 8);
            expect(Number(e7.toFixed(2))).toBe(2637.02);
            expect(Number(c8.toFixed(2))).toBe(4186.01);
        });

        test.each(['equal', 'just intonation', 'pythagorean', 'quarter comma meantone'])(
            'every octave of %s is built from its own root',
            (name) => {
                const t = new Temperament(name);
                const n = t.numberOfSemitonesInOctave;
                for (let i = n; i < t.freqs.length; i++) {
                    expect(t.freqs[i] / t.freqs[i - n]).toBeCloseTo(2, 9);
                }
            },
        );

        test('equal 12 reaches C8 and matches the predefined equal temperament', () => {
            const t = new Temperament('just intonation');
            t.generateEqualTemperament(12);
            const equal = new Temperament('equal');
            expect(t.numberOfNotesInTemperament).toBe(8 * 12 + 1);
            expect(Number(t.freqs[t.freqs.length - 1].toFixed(2))).toBe(4186.01); // C8
            t.freqs.forEach((f, i) => expect(f).toBeCloseTo(equal.freqs[i], 9));
        });
    });

    describe('Comparison with Music Blocks v3', () => {
        // v3 values come from js/utils/musicutils-temperament.js (the `ratios` of each entry in
        // `TEMPERAMENT`) and js/utils/musicutils-constants.js (`C8`) in sugarlabs/musicblocks.
        const v3Edo = (steps: number): number[] =>
            Array.from({ length: steps }, (_, i) => Math.pow(2, i / steps));

        const V3_A4 = 440;
        const V3_C8 = 4186.01;

        interface V3Table {
            name: string;
            create: () => Temperament;
            ratios: number[];
            /** Index of A within an octave, where v3 names the notes. */
            aIndex?: number;
        }

        const createEdo = (steps: number) => (): Temperament => {
            const t = new Temperament();
            t.generateEqualTemperament(steps);
            return t;
        };

        const tables: V3Table[] = [
            {
                name: 'equal',
                create: () => new Temperament('equal'),
                ratios: v3Edo(12),
                aIndex: 9,
            },
            { name: 'equal 5', create: createEdo(5), ratios: v3Edo(5) },
            { name: 'equal 7', create: createEdo(7), ratios: v3Edo(7) },
            { name: 'equal 17', create: createEdo(17), ratios: v3Edo(17) },
            {
                name: 'equal 19',
                create: createEdo(19),
                ratios: v3Edo(19),
                aIndex: 14,
            },
            { name: 'equal 31', create: createEdo(31), ratios: v3Edo(31) },
            {
                name: 'just intonation',
                create: () => new Temperament('just intonation'),
                ratios: [
                    1,
                    16 / 15,
                    9 / 8,
                    6 / 5,
                    5 / 4,
                    4 / 3,
                    45 / 32,
                    3 / 2,
                    8 / 5,
                    5 / 3,
                    9 / 5,
                    15 / 8,
                ],
                aIndex: 9,
            },
            {
                name: 'pythagorean',
                create: () => new Temperament('pythagorean'),
                ratios: [
                    1,
                    256 / 243,
                    9 / 8,
                    32 / 27,
                    81 / 64,
                    4 / 3,
                    729 / 512,
                    3 / 2,
                    128 / 81,
                    27 / 16,
                    16 / 9,
                    243 / 128,
                ],
                aIndex: 9,
            },
            {
                name: 'third comma meantone',
                create: () => new Temperament('third comma meantone'),
                ratios: [
                    1, 1.037156, 1.075693, 1.115656, 1.157109, 1.200103, 1.244694, 1.290943,
                    1.338902, 1.38865, 1.440247, 1.493762, 1.549255, 1.60682, 1.666524, 1.728445,
                    1.792668, 1.859266, 1.92835,
                ],
                aIndex: 14,
            },
            {
                name: 'quarter comma meantone',
                create: () => new Temperament('quarter comma meantone'),
                ratios: [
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
                ],
                aIndex: 15,
            },
        ];

        describe.each(tables)('$name', ({ create, ratios, aIndex }) => {
            const steps = ratios.length;

            test('has the same number of notes per octave as v3', () => {
                expect(create().numberOfSemitonesInOctave).toBe(steps);
            });

            test('first octave ratios match v3', () => {
                const f = create().freqs;
                ratios.forEach((ratio, i) => {
                    expect(f[i] / f[0]).toBeCloseTo(ratio, 6);
                });
            });

            test('every note doubles from one octave to the next', () => {
                const f = create().freqs;
                for (let i = 0; i + steps < f.length; i++) {
                    expect(f[i + steps] / f[i]).toBeCloseTo(2, 9);
                }
            });

            test('every octave has the v3 ratios above its own C', () => {
                const f = create().freqs;
                for (let octave = 0; octave < 8; octave++) {
                    ratios.forEach((ratio, i) => {
                        expect(f[octave * steps + i] / f[octave * steps]).toBeCloseTo(ratio, 6);
                    });
                }
            });

            test('runs from C0 up to C8, which is 256 times C0', () => {
                const t = create();
                expect(t.numberOfNotesInTemperament).toBe(8 * steps + 1);
                expect(t.freqs[8 * steps] / t.freqs[0]).toBeCloseTo(256, 6);
            });

            if (aIndex !== undefined) {
                test('A4 is 440 Hz', () => {
                    const a4 = create().getFreqByModalIndexAndOctave(aIndex, 4);
                    expect(a4).toBeCloseTo(V3_A4, 2);
                });
            }
        });

        test('C8 of equal temperament is the v3 C8', () => {
            const t = new Temperament('equal');
            expect(t.getFreqByModalIndexAndOctave(0, 8)).toBeCloseTo(V3_C8, 2);
        });
    });
});
