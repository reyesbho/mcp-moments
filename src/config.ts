import { config as loadEnv } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// El .env vive en la raíz del proyecto (un nivel arriba de src/ o dist/).
// quiet: dotenv no debe escribir en stdout, que es el canal del protocolo MCP.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
loadEnv({ path: resolve(root, '.env'), quiet: true });

export interface Config {
    apiBaseUrl: string;
    email: string;
    password: string;
    firebaseApiKey: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
    const missing = ['API_BASE_URL', 'API_EMAIL', 'API_PASSWORD', 'FIREBASE_API_KEY'].filter(k => !env[k]);
    if (missing.length) {
        throw new Error(`Faltan variables de entorno: ${missing.join(', ')}. Revisa .env.example.`);
    }
    return {
        apiBaseUrl: env.API_BASE_URL!.replace(/\/+$/, '').replace(/\/api$/, ''),
        email: env.API_EMAIL!,
        password: env.API_PASSWORD!,
        firebaseApiKey: env.FIREBASE_API_KEY!,
    };
}
