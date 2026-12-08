import { useState } from 'react'
import { Button } from '@/components/ui/button'

/** Copies `value` to the clipboard and confirms with "Copied" (object IDs on Access denied and Settings). */
export function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(value)
    setCopied(true)
  }
  return <Button size="sm" variant="outline" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</Button>
}
