import { ArrowRight, Ellipsis, HardDrive } from 'lucide-react'
import { Link } from 'react-router'
import FloatingPanel from './FloatingPanel'

export default function ProjectMore({ example, saveWarning }: { example: boolean; saveWarning: string }) {
  return <FloatingPanel title="更多" triggerLabel="更多" triggerClassName="more-trigger" trigger={
    <><Ellipsis aria-hidden="true" /><span>更多</span></>
  }>
    <nav className="more-links" aria-label="示例">
      {!example && <Link to="/euclidean-demo">欧几里得示例 <ArrowRight size={13} aria-hidden="true" /></Link>}
      <Link to="/engine">引擎示例 <ArrowRight size={13} aria-hidden="true" /></Link>
    </nav>
    <p className="more-storage"><HardDrive size={13} aria-hidden="true" />
      {saveWarning ? '请导出工程备份' : example ? '示例单独保存在此浏览器' : '工程保存在此浏览器'}
    </p>
  </FloatingPanel>
}
