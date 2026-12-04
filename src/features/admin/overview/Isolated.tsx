// A line of text from the server that takes its own direction (dir="auto"), with IP addresses kept left-to-right inside it.
import { Fragment } from 'react'

const ADDRESS = /(\b\d{1,3}(?:\.\d{1,3}){3}\b|\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}\b)/gi

/** Splits `text` into plain parts and IP addresses (every odd part is an address). Pure, so it is unit-tested. */
export function splitAddresses(text: string): string[] {
  return text.split(ADDRESS)
}

export function Isolated({ text, className }: { text: string; className?: string }) {
  return (
    <span dir="auto" className={className}>
      {splitAddresses(text).map((part, i) =>
        i % 2 === 1 ? (
          <bdi key={i} dir="ltr">
            {part}
          </bdi>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </span>
  )
}
