// After a phone approved another device: a short "Done" and then the phone leaves the approve screen, closing the tab when the app itself opened it, else replacing the page with Home (owner).

/** How long "Done: … is signed in" stays before the phone leaves (owner: about 1.5 s). */
export const QC_DONE_MS = 1500

/**
 * Decision: only the device being signed in needs to stay open, not the phone. A tab a script opened can close
 * itself; one the camera app opened usually cannot, so the page then becomes Home, replacing the approve screen so
 * Back does not return to it.
 */
export function leaveAfterApproval(goHome: () => void): void {
  if (window.opener) {
    try {
      window.close()
    } catch {
      // not allowed: Home below
    }
    setTimeout(() => {
      if (!window.closed) goHome()
    }, 300)
    return
  }
  goHome()
}

/** A label inside a sentence, isolated in the page's direction (the closed-list label is page-language text). */
export function isolateIn(dir: 'ltr' | 'rtl', text: string): string {
  return `${dir === 'rtl' ? '⁧' : '⁦'}${text}⁩`
}
