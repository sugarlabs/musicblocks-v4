/*
 * Copyright (c) 2026 Sugar Labs.
 *
 * Licensed under the AGPL-3.0 License.
 */

import * as Tone from 'tone';

import { InvalidArgumentError } from '../errors';
import SynthUtils from '../synthUtils';

vi.mock('tone', async (importOriginal) => {
    const tone = await importOriginal<typeof import('tone')>();
    return {
        ...tone,
        Synth: class {
            toDestination() {
                return this;
            }
        },
    };
});

function createSynthUtils(): SynthUtils {
    const synthUtils = Object.create(SynthUtils.prototype) as SynthUtils;
    synthUtils.builtinSynths = new Map();
    synthUtils.samplerSynths = new Map();
    synthUtils.playerSynths = new Map();
    synthUtils.samples = {};
    return synthUtils;
}

describe('SynthUtils', () => {
    test('setVolume updates the volume of a builtin synth in the map', () => {
        const synth = { volume: { value: 0 } } as unknown as Tone.PolySynth;
        const synthUtils = createSynthUtils();
        synthUtils.builtinSynths.set('test synth', synth);

        synthUtils.setVolume('test synth', 50);

        expect(synth.volume.value).toBe(Tone.gainToDb(0.5));
    });

    test('setVolume scales defaultVolume on both sides of the 50 threshold for a sample', () => {
        const sampler = { volume: { value: 0 } } as unknown as Tone.Sampler;
        const synthUtils = createSynthUtils();
        synthUtils.samples = {
            piano: {
                name: 'piano',
                category: 'keys',
                tonal: true,
                centerNote: 'C4',
                defaultVolume: 80,
                data: '',
            },
        };
        synthUtils.samplerSynths.set('piano', sampler);

        synthUtils.setVolume('piano', 25);
        expect(sampler.volume.value).toBe(Tone.gainToDb(0.4));

        synthUtils.setVolume('piano', 75);
        expect(sampler.volume.value).toBe(Tone.gainToDb(0.9));
    });

    test('getBuiltinSynth returns a stored synth and throws InvalidArgumentError when missing', () => {
        const synth = { volume: { value: 0 } } as unknown as Tone.PolySynth;
        const synthUtils = createSynthUtils();
        synthUtils.builtinSynths.set('electronic synth', synth);

        expect(synthUtils.getBuiltinSynth('electronic synth')).toBe(synth);
        expect(() => synthUtils.getBuiltinSynth('missing')).toThrow(InvalidArgumentError);
    });

    test('getSamplerSynth and getPlayerSynth throw InvalidArgumentError when missing', () => {
        const synthUtils = createSynthUtils();

        expect(() => synthUtils.getSamplerSynth('missing')).toThrow(InvalidArgumentError);
        expect(() => synthUtils.getPlayerSynth('missing')).toThrow(InvalidArgumentError);
    });
});
