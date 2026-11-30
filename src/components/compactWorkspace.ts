const compactWorkspace = window.matchMedia('(max-width: 1120px)')

export const readCompactWorkspace = () => compactWorkspace.matches
export function subscribeCompactWorkspace(listener: () => void) {
  compactWorkspace.addEventListener('change', listener)
  return () => compactWorkspace.removeEventListener('change', listener)
}
