import { DrumMachine, validateImport } from './engine'

export function mountEngineDemo(root: HTMLElement) {
  const engine = new DrumMachine()
  const events = new AbortController()
  const options = { signal: events.signal }
  const find = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-demo="${name}"]`)!
  const position = find<HTMLParagraphElement>('position')
  const feedback = find<HTMLParagraphElement>('feedback')
  const input = find<HTMLInputElement>('project')
  let importRequest = 0

  function render() {
    const { pattern, queued, step, status, songRow } = engine.getSnapshot()
    find<HTMLButtonElement>('next').disabled = songRow !== null
    position.textContent = [songRow !== null && `第 ${songRow + 1} 段`, `Pattern ${pattern}`, step === null ? '已停止' : `第 ${step + 1} 步`,
      queued && `待切换 ${queued}`, status === 'interrupted' && '音频中断'].filter(Boolean).join(' · ')
  }

  function report(error: unknown) {
    if (!events.signal.aborted) feedback.textContent = error instanceof Error ? error.message : String(error)
  }

  const unsubscribe = engine.subscribe(render)
  render()

  find('play').addEventListener('click', () => void engine.play().catch(report), options)
  find('song').addEventListener('click', () => void engine.playSong().catch(report), options)
  find('stop').addEventListener('click', () => engine.stop(), options)
  for (const voice of ['kick', 'bassA', 'bassB', 'break'] as const) {
    find(voice === 'kick' ? 'preview' : voice).addEventListener('click', () => {
      const track = engine.listVoices().find(({ instrument }) => instrument === voice)
      if (!track) return report(new Error('这个工程没有该器乐的声部'))
      void engine.triggerVoice(track.id).catch(report)
    }, options)
  }
  find('next').addEventListener('click', () => engine.queuePattern(engine.getSnapshot().pattern === 'A' ? 'B' : 'A'), options)
  find('edit').addEventListener('click', () => {
    const { pattern } = engine.getSnapshot()
    const track = engine.listVoices().find(({ instrument }) => instrument === 'kick')
    if (!track) return report(new Error('这个工程没有底鼓声部'))
    const hit = engine.exportProject().patterns[pattern].tracks.find(({ id }) => id === track.id)!.steps[0]
    engine.setStep(pattern, track.id, 0, hit ? null : { kind: 'drum', velocity: 0.72 })
    feedback.textContent = `底鼓第 1 步已${hit ? '关闭' : '开启'}`
  }, options)
  input.addEventListener('change', async () => {
    const [file] = input.files ?? []
    input.value = ''
    if (!file) return
    const request = ++importRequest
    try {
      const candidate = await validateImport(JSON.parse(await file.text()))
      if (events.signal.aborted || request !== importRequest) return
      engine.loadProject(candidate)
      find<HTMLButtonElement>('song').disabled = !engine.exportProject().song?.sections.length
      feedback.textContent = '工程已载入'
    } catch (error) {
      if (request === importRequest) report(error)
    }
  }, options)

  function dispose() {
    events.abort()
    unsubscribe()
    void engine.dispose()
  }

  window.addEventListener('pagehide', (event) => {
    if (event.persisted) engine.stop()
    else dispose()
  }, options)
  return dispose
}
