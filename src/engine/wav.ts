// Stereo signed PCM. The same writer handles offline buffers and worklet blocks.
type Stereo = [Float32Array, Float32Array]
export function encodeWav(blocks: Stereo[], rate: number) {
  if (!Number.isInteger(rate) || rate <= 0 || rate > 0x3fffffff) throw new Error('无效的采样率')
  const frames = blocks.reduce((n, [left]) => n + left.length, 0)
  if (!frames || frames > 0x3ffffff0) throw new Error('录音为空或超出 WAV 长度限制')
  const header = new DataView(new ArrayBuffer(44))
  const tag = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) header.setUint8(offset + i, text.charCodeAt(i))
  }
  tag(0, 'RIFF')
  header.setUint32(4, 36 + frames * 4, true)
  tag(8, 'WAVEfmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, 2, true)
  header.setUint32(24, rate, true)
  header.setUint32(28, rate * 4, true)
  header.setUint16(32, 4, true)
  header.setUint16(34, 16, true)
  tag(36, 'data')
  header.setUint32(40, frames * 4, true)
  const parts: BlobPart[] = [header]
  let peak = 0
  for (const channels of blocks) {
    if (channels[0].length !== channels[1].length) throw new Error('左右声道长度不一致')
    const data = new DataView(new ArrayBuffer(channels[0].length * 4))
    for (let ch = 0; ch < 2; ch++) {
      const samples = channels[ch]
      for (let i = 0; i < samples.length; i++) {
        const sample = Math.max(-1, Math.min(1, samples[i]))
        peak = Math.max(peak, Math.abs(sample))
        data.setInt16(4 * i + 2 * ch, Math.round(sample * (sample < 0 ? 32768 : 32767)), true)
      }
    }
    parts.push(data)
  }
  return { blob: new Blob(parts, { type: 'audio/wav' }), peak, frames, rate }
}

const processor = `
class Recorder extends AudioWorkletProcessor {
  constructor() {
    super()
    this.running = true
    this.reset()
    this.port.onmessage = () => {
      this.running = false
      if (this.used) this.port.postMessage(this.channels.map(c => c.slice(0, this.used)))
      this.port.postMessage(null)
    }
  }
  reset() {
    this.channels = [new Float32Array(8192), new Float32Array(8192)]
    this.used = 0
  }
  process(inputs) {
    if (!this.running) return false
    const [left, right] = inputs[0]
    if (left) {
      this.channels[0].set(left, this.used)
      this.channels[1].set(right || left, this.used)
      this.used += left.length
      if (this.used === 8192) {
        this.port.postMessage(this.channels, this.channels.map(c => c.buffer))
        this.reset()
      }
    }
    return true
  }
}
registerProcessor('x0x-recorder', Recorder)`
const registered = new WeakSet<AudioContext>()
export async function recordOutput(context: AudioContext, source: AudioNode, onLimit: () => void) {
  if (!context.audioWorklet) throw new Error('实时录音需要支持 AudioWorklet 的 HTTPS 页面或本机环境')
  if (!registered.has(context)) {
    const url = URL.createObjectURL(new Blob([processor], { type: 'text/javascript' }))
    try { await context.audioWorklet.addModule(url) } finally { URL.revokeObjectURL(url) }
    registered.add(context)
  }
  const node = new AudioWorkletNode(context, 'x0x-recorder', { channelCount: 2, channelCountMode: 'explicit' })
  const blocks: Stereo[] = []
  let frames = 0
  let finish!: () => void
  const done = new Promise<void>(resolve => { finish = resolve })
  node.port.onmessage = ({ data }: MessageEvent<Stereo | null>) => {
    if (!data) return finish()
    blocks.push(data)
    frames += data[0].length
    if (frames >= context.sampleRate * 300) onLimit()
  }
  source.connect(node)
  node.connect(context.destination) // silent output keeps the recording branch active
  return {
    rate: context.sampleRate,
    async stop(cancel = false) {
      node.port.postMessage('stop')
      try {
        if (cancel) return
        await Promise.race([done, new Promise<void>(resolve => setTimeout(resolve, 1000))])
        return encodeWav(blocks, context.sampleRate)
      } finally {
        source.disconnect(node)
        node.disconnect()
        node.port.close()
        blocks.length = 0
      }
    },
  }
}
