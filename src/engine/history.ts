import type { Project } from './project'

// Sample payloads are immutable strings. Keep their references out of the
// structured clone, even for edits to unrelated tracks.
export function copyProject(project: Project): Project {
  const tracks = project.tracks.map(track => track.kind === 'break' ? { ...track, sample: null, sampleB: null } : track)
  const copy: Project = structuredClone({ ...project, tracks })
  project.tracks.forEach((track, index) => {
    const target = copy.tracks[index]
    if (track.kind === 'break' && target.kind === 'break') {
      target.sample = track.sample && { ...track.sample }
      target.sampleB = track.sampleB && { ...track.sampleB }
    }
  })
  return copy
}

export class ProjectHistory {
  private past: Project[] = []
  private future: Project[] = []
  private current: Project
  private grouping = false
  private grouped = false

  constructor(project: Project) {
    this.current = copyProject(project)
  }

  get canUndo() { return this.past.length > 0 }
  get canRedo() { return this.future.length > 0 }

  group(active: boolean) {
    this.grouping = active
    this.grouped = false
  }

  record(project: Project) {
    if (!this.grouped) this.past.push(this.current)
    if (this.past.length > 40) this.past.shift()
    this.grouped = this.grouping
    this.current = copyProject(project)
    this.future = []
  }

  move(direction: 'undo' | 'redo') {
    const from = direction === 'undo' ? this.past : this.future
    const to = direction === 'undo' ? this.future : this.past
    const next = from.pop()
    if (!next) return
    this.group(false)
    to.push(this.current)
    this.current = next
    return copyProject(next)
  }
}
