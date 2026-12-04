// Vite injects import.meta.env at build time (same shape as vite/client's declaration).
interface ImportMetaEnv {
  readonly VITE_ROOMS_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
