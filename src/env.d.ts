
/// <reference types="vite/client" />


export {};

declare global {
  namespace NodeJS {
    interface ProcessEnv {
      GEMINI_API_KEY?: string;
      GEMINI_API_URL?: string;
      NODE_ENV?: string;
    }
  }
}