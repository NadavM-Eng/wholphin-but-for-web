// Unicode direction isolates for values put into translated sentences, so a Latin name inside a Hebrew line (or the reverse) keeps its own direction without turning the line around.

/** `text` in a first-strong isolate (FSI … PDI): it takes its own direction, the sentence around it keeps the page's. */
export const isolate = (text: string): string => `⁨${text}⁩`

/** `text` in a left-to-right isolate (LRI … PDI): numbers with signs, paths, addresses. */
export const ltr = (text: string): string => `⁦${text}⁩`
