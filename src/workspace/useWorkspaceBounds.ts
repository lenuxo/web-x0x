import { useLayoutEffect, useRef, useState } from 'react'

export function useWorkspaceBounds(performing: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  const [singlePane, setSinglePane] = useState(() => innerWidth < 960 || innerHeight < 540)

  useLayoutEffect(() => {
    const element = ref.current!
    const measure = () => setSinglePane(element.clientWidth < 960 || element.clientHeight < 400)
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [performing])

  return { ref, singlePane }
}
