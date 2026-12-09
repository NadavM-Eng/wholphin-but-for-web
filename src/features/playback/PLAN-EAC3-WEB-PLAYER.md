# Plan: AC-3 / E-AC-3 sound in the browser (pointer)

The plan for playing AC-3 / E-AC-3 films with zero server conversion now lives in its own repository, the
standalone library `eac3-web-player` (private for now), in `docs/PLAN.md` there. Research behind it:
`RESEARCH-EAC3.md` in this folder.

In short: the browser reads the film once (Mediabunny), copies the picture into the `<video>` through Media Source
Extensions, and turns AC-3 / E-AC-3 that the browser cannot decode into FLAC (FFmpeg and libFLAC in WebAssembly)
in a second source buffer, so the browser itself keeps sound and picture in sync. Two independent critic reviews
shaped it.

For this app it matters at Part F only (a new playback backend, a capability, a setting and a new dependency, all
for the lead's review). Until then nothing in this repository changes for it.
