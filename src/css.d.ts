declare module '*.css';
/** Ядро WebAssembly: сборщик кладёт байты прямо в код игры. */
declare module '*.wasm' {
  const bytes: Uint8Array;
  export default bytes;
}
