// Brings in the browser's WebGPU types and Vite's client types, which declare `*.wgsl?raw` imports as strings.
// It is here so that tsc has an input under src/ before any feature code exists.
/// <reference types="@webgpu/types" />
/// <reference types="vite/client" />
