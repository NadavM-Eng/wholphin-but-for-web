// Runs once after the whole run: the sweep removes any `wholphin-e2e-*` object an admin test failed to clean up.
import { sweepLeftovers } from './fixtures/sweep'

export default async function globalTeardown() {
  const removed = await sweepLeftovers().catch((e: unknown) => {
    console.warn(`e2e: teardown sweep skipped: ${e instanceof Error ? e.message : String(e)}`)
    return [] as string[]
  })
  if (removed.length) console.warn(`e2e: teardown sweep removed ${removed.length} leftover object(s): ${removed.join(', ')}`)
}
