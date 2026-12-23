declare module 'cloudflare:node' {
  export function httpServerHandler(options: { port: number }): {
    fetch(request: Request, env?: unknown, ctx?: unknown): Response | Promise<Response>;
  };
}

declare module 'cloudflare:workers' {
  export interface HyperdriveBinding {
    connectionString: string;
  }

  export interface WorkerEnv {
    HYPERDRIVE?: HyperdriveBinding;
    DATABASE_URL?: string;
    FIREBASE_PROJECT_ID?: string;
  }

  export const env: WorkerEnv;
}
