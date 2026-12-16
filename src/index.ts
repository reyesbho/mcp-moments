#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { SweetMomentsClient } from './api/client.js';
import { loadConfig } from './config.js';
import { registerTools } from './tools.js';

// IMPORTANTE: con transporte stdio, stdout es el canal del protocolo.
// Todo log debe ir a stderr (console.error), nunca a console.log.
async function main() {
    const config = loadConfig();
    const server = new McpServer(
        { name: 'sweet-moments', version: '2.0.0' },
        {
            instructions:
                'Herramientas para gestionar los pedidos de la pastelería Sweet Moments (México, MXN). ' +
                'Antes de crear un pedido consulta listar_productos para usar nombres y tamaños reales, ' +
                'y confirma con el usuario cliente, fecha/hora, productos y total.',
        },
    );
    registerTools(server, new SweetMomentsClient(config));
    await server.connect(new StdioServerTransport());
    console.error(`[mcp-moments] listo · API ${config.apiBaseUrl}`);
}

main().catch(err => {
    console.error('[mcp-moments] error fatal:', err instanceof Error ? err.message : err);
    process.exit(1);
});
