import type { Project, Song } from './project'

export type Cursor = { row: number; position: number }
export const emptySong: Song = { sections: [], loop: false, seed: 41203 }

export function nextCursor(project: Project, cursor: Cursor, loop: boolean): Cursor | null {
  const sections = project.song!.sections
  const { row, position } = cursor
  const section = sections[row]
  if (position + 1 < project.patterns[section.pattern].length * section.repeats) return { row, position: position + 1 }
  if (row + 1 < sections.length) return { row: row + 1, position: 0 }
  return loop ? { row: 0, position: 0 } : null
}

export function songSteps(project: Project) {
  return project.song?.sections.reduce((sum, row) => sum + project.patterns[row.pattern].length * row.repeats, 0) ?? 0
}
