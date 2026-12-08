import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ui } from '@/lib/i18n'

/** Copies `value` to the clipboard and confirms with "Copied" (object IDs on Access denied and Settings). */
export function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(value)
    setCopied(true)
  }
  return <Button size="sm" variant="outline" onClick={() => void copy()}>{copied ? ui.common.copied : ui.common.copy}</Button>
}
