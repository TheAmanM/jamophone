import { instrumentOf, type Layer } from '../model'

interface Preset {
  /** Sine amplitudes, beginning with the fundamental. Web Audio normalizes the peak. */
  harmonics: number[]
  /** Seconds to the peak, decay time constant, fraction held, seconds after key-up. */
  envelope: [attack: number, decay: number, sustain: number, release: number]
  /** Independently decaying resonances of hammers, bars, tines and picks. */
  strikes?: [frequencyRatio: number, gain: number, decay: number][]
  /** A second player or string, offset in cents. */
  unison?: number
  /** Bend into the pitch, then add a delayed vibrato (both in cents). */
  bend?: number
  vibrato?: number
}

const presets: Record<string, Record<string, Preset>> = {
  piano: {
    Upright: {
      harmonics: [1, .52, .22, .12, .06, .08],
      envelope: [.004, .43, .24, .055], strikes: [[3.01, .28, .09], [7.06, .17, .035]],
    },
    Grand: {
      harmonics: [1, .29, .17, .17, .04, .03, .04, .02],
      envelope: [.007, .87, .3, .13], unison: 3, strikes: [[2.002, .32, .28], [5.02, .24, .13]],
    },
    Felt: {
      harmonics: [1, .13, .035],
      envelope: [.015, .32, .2, .085], strikes: [[2.01, .15, .06]],
    },
    Electric: {
      harmonics: [1, .04, .23, .02, .07],
      envelope: [.003, .59, .34, .09], strikes: [[5.98, .35, .21]],
    },
  },
  synth: {
    'Soft saw': {
      harmonics: [1, .45, .28, .19, .14, .1, .08, .05, .04, .03],
      envelope: [.017, .13, .8, .084], unison: -9,
    },
    Square: {
      harmonics: [1, 0, .333, 0, .2, 0, .143, 0, .111, 0, .091, 0, .077],
      envelope: [.004, .08, .68, .023],
    },
    'Glass pad': {
      harmonics: [1, .09, .05, .32, 0, 0, .13, .09],
      envelope: [.11, .6, .83, .26], unison: 7, vibrato: 4,
    },
    Pluck: {
      harmonics: [1, .32, .28, .09, .18],
      envelope: [.002, .083, .15, .032], strikes: [[4, .45, .036], [8, .2, .022]], bend: 95,
    },
  },
  marimba: {
    'Soft mallets': {
      harmonics: [1, .045],
      envelope: [.006, .22, .13, .085], strikes: [[4, .28, .054]],
    },
    'Hard mallets': {
      harmonics: [1, .11, .035, .09],
      envelope: [.002, .14, .12, .056], strikes: [[4, .55, .068], [9.93, .42, .022]],
    },
    Kalimba: {
      harmonics: [1, .31, .09],
      envelope: [.003, .28, .16, .095], strikes: [[5.93, .39, .11], [12.1, .19, .042]],
    },
  },
  bells: {
    Glockenspiel: {
      harmonics: [1, .02, .03],
      envelope: [.002, .75, .22, .24], strikes: [[2.76, .57, .28], [5.4, .31, .16]],
    },
    'Music box': {
      harmonics: [1, .32, .05, .14],
      envelope: [.002, .23, .14, .11], strikes: [[6.27, .43, .087]],
    },
    Celesta: {
      harmonics: [1, .13, .24],
      envelope: [.009, .47, .23, .18], strikes: [[3.97, .35, .24], [6.8, .15, .054]],
    },
  },
  strings: {
    Section: {
      harmonics: [1, .56, .39, .32, .2, .14, .1, .06, .08, .05, .03],
      envelope: [.082, .42, .89, .17], unison: 11, vibrato: 8,
    },
    'Solo violin': {
      harmonics: [1, .72, .23, .46, .13, .26, .17, .05, .12, .08, .07, .05],
      envelope: [.036, .16, .84, .083], bend: -24, vibrato: 19,
    },
    Plucked: {
      harmonics: [1, .14, .26, .08, .04],
      envelope: [.003, .13, .13, .059], strikes: [[3.02, .38, .044], [5.06, .23, .035]],
    },
  },
  guitar: {
    Nylon: {
      harmonics: [1, .39, .11, .04, .08],
      envelope: [.006, .34, .22, .082], strikes: [[3, .24, .097], [5, .15, .057]],
    },
    Steel: {
      harmonics: [1, .49, .12, .22, .08, .19, .07, .06, .11],
      envelope: [.003, .51, .26, .11], strikes: [[4.01, .31, .15], [8.05, .3, .08]], bend: 14,
    },
    Muted: {
      harmonics: [1, .21, .11],
      envelope: [.002, .061, .1, .022], strikes: [[2, .49, .044], [7, .17, .016]], bend: 32,
    },
  },
  bass: {
    Finger: {
      harmonics: [1, .35, .16, .05],
      envelope: [.009, .35, .5, .065], strikes: [[3, .35, .085]], bend: 17,
    },
    Pick: {
      harmonics: [1, .5, .31, .12, .18, .07, .08],
      envelope: [.003, .23, .4, .041], strikes: [[5, .46, .068], [9, .29, .03]], bend: 36,
    },
    Sub: {
      harmonics: [1, .07, .025],
      envelope: [.021, .29, .86, .095], bend: 52,
    },
  },
  flute: {
    Concert: {
      harmonics: [1, .19, .06, .035],
      envelope: [.037, .22, .9, .065], bend: -32, vibrato: 12,
    },
    Wooden: {
      harmonics: [1, .04, .29, .06, .11],
      envelope: [.022, .19, .76, .051], bend: -12, vibrato: 5,
    },
    'Pan pipes': {
      harmonics: [1, .37, .12, .1],
      envelope: [.047, .17, .58, .12], strikes: [[2.03, .23, .095]], bend: -86, vibrato: 16,
    },
  },
  trumpet: {
    Open: {
      harmonics: [1, .86, .74, .51, .32, .17, .11, .04],
      envelope: [.024, .14, .8, .049], bend: -61, vibrato: 9,
    },
    Muted: {
      harmonics: [.75, .24, .53, .71, .65, .32, .18, .11, .07],
      envelope: [.012, .12, .68, .034], bend: -23, vibrato: 6,
    },
    Section: {
      harmonics: [1, .8, .49, .34, .29, .2, .16, .14, .1, .07, .04],
      envelope: [.042, .24, .87, .097], unison: -13, bend: -45, vibrato: 7,
    },
  },
}

export function pitchedPreset({ instrument, sound }: Layer): Preset {
  const bank = presets[instrument]
  return bank[sound.preset] ?? bank[instrumentOf(instrument).sounds[0]]
}
