import { Volume2, VolumeX } from 'lucide-react'
import FloatingPanel from './FloatingPanel'

export default function MasterVolume({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const Icon = value ? Volume2 : VolumeX
  return <FloatingPanel title="主音量" triggerLabel={`主音量 ${value}%`} triggerClassName="master-trigger"
    trigger={<><Icon aria-hidden="true" /><span>{value}%</span></>}>
    <label className="master-level">
      <span>音量</span><output>{value}%</output>
      <input type="range" aria-label="主音量" aria-valuetext={`${value}%`} min="0" max="100" value={value}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
    </label>
  </FloatingPanel>
}
