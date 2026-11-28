import type { BassStep, BassTone, BreakSample } from './arrangement'

export async function decodeBreak(context: BaseAudioContext, sample: BreakSample) {
  const bytes = Uint8Array.from(atob(sample.base64), (symbol) => symbol.charCodeAt(0))
  const buffer = await context.decodeAudioData(bytes.buffer).catch(() => {
    throw new Error('无法解码循环，请尝试 WAV 或 MP3')
  })
  if (buffer.duration < 0.32 || buffer.duration > 20) throw new Error('循环长度须在 0.32–20 秒之间')
  return buffer
}

export function makeDemoLoop(context: BaseAudioContext, variation = false) {
  const rate = context.sampleRate
  const buffer = context.createBuffer(1, rate * 2, rate)
  const samples = buffer.getChannelData(0)
  let random = variation ? 1789 : 216
  let lowNoise = 0
  for (let index = 0; index < samples.length; index++) {
    const time = index / rate
    const step = Math.floor(time * 8)
    const local = time - step / 8
    const beat = time % 0.5
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0
    const noise = random / 2147483648 - 1
    lowNoise += 0.22 * (noise - lowNoise)
    const fade = Math.min(1, local * 300)
    const kick = step % 8 === 0 || (variation ? step === 6 || step === 14 : step === 10)
      ? Math.sin(2 * Math.PI * (49 * local + 3.6 * (1 - Math.exp(-local * 40)))) * Math.exp(-local * 25) * 0.72 : 0
    const snare = (variation ? [4, 11, 12, 15].includes(step) : step % 8 === 4)
      ? (lowNoise * 0.85 + Math.sin(2 * Math.PI * 181 * beat) * 0.37) * Math.exp(-local * 32) : 0
    const hat = (noise - lowNoise) * Math.exp(-local * (step % 4 === 2 ? 55 : 125)) * 0.22
    samples[index] = (kick + snare + hat) * fade
  }
  return buffer
}

function frequency(note: number) {
  return 440 * 2 ** ((note - 69) / 12)
}

export function makeBassVoice(context: BaseAudioContext, tone: BassTone, step: BassStep, from: number | undefined, time: number, duration: number, tied: boolean) {
  const source = context.createOscillator()
  const filter = context.createBiquadFilter()
  source.type = 'sawtooth'
  filter.type = 'lowpass'
  filter.Q.value = 0.7 + tone.resonance * 0.155
  const targetHz = frequency(step.note)
  const end = time + duration * (tied ? 1 : 0.85)
  const cutoff = tone.cutoff
  const sweep = Math.min(context.sampleRate * 0.42, cutoff * (1 + tone.envelope / 21) * (step.accent ? 1.27 : 1))
  filter.frequency.setValueAtTime(from === undefined || step.accent ? sweep : cutoff * 1.25, time)
  filter.frequency.exponentialRampToValueAtTime(cutoff, Math.min(end, time + tone.decay / 1000))
  source.frequency.setValueAtTime(from === undefined ? targetHz : frequency(from), time)
  if (from !== undefined) source.frequency.exponentialRampToValueAtTime(targetHz, time + Math.min(0.078, duration * 0.67))
  source.connect(filter)
  return { source, filter, end, level: (step.accent ? 0.74 : 0.47) * tone.level / 100 }
}
