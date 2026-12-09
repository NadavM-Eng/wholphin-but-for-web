// Empty stand-in for onnxruntime-node and sharp (package.json overrides): the browser build of
// @huggingface/transformers never imports them, so loading this means Node code asked for them.
throw new Error('Wholphin Web installs no Node backend for @huggingface/transformers: use its browser build')
