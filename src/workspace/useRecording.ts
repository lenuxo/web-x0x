import { useEffect, useRef, useState } from 'react'
import type { DrumMachine } from '../engine'

type Recorder = Awaited<ReturnType<DrumMachine['record']>>
export type Wav = Awaited<ReturnType<DrumMachine['renderSong']>>

export function useRecording(engine: DrumMachine) {
  const recorder = useRef<Recorder | null>(null)
  const [rate, setRate] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [take, setTake] = useState<Wav>()
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      void recorder.current?.stop(true)
      recorder.current = null
    }
  }, [engine])
  useEffect(() => {
    if (!rate) return
    const start = performance.now()
    const timer = setInterval(() => setSeconds(Math.floor((performance.now() - start) / 1000)), 500)
    return () => clearInterval(timer)
  }, [rate])
  async function stop(cancel = false) {
    const active = recorder.current
    if (!active) return
    recorder.current = null
    setBusy(true)
    setRate(0)
    try {
      const file = await active.stop(cancel)
      if (file) setTake(file)
    } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  async function start() {
    setBusy(true)
    setError('')
    try {
      const active = await engine.record(() => void stop())
      if (!mounted.current) return void active.stop(true)
      recorder.current = active
      setSeconds(0)
      setRate(active.rate)
    } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  return { start, stop, rate, seconds, busy, error, take }
}
