import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { comparePaths } from './engine.mjs';

const absolutePath = z.string().min(1).refine(value => path.isAbsolute(value), {
  message: 'Use an absolute local file path.'
});

const inputSchema = {
  a: absolutePath.describe('Absolute path to the first local image or video.'),
  b: absolutePath.describe('Absolute path to the second local image or video.'),
  offset: z.number().finite().optional().describe('Seconds added to B’s playback time. Example: 0.5 compares A at 2.0s with B at 2.5s.'),
  at: z.number().finite().min(0).optional().describe('Time in seconds on A’s timeline for the rendered frame. Defaults to the most changed point.'),
  mode: z.enum(['diff', 'side', 'wipe', 'blend']).optional().describe('Comparison layout for the exported PNG and HTML report. Default is diff.'),
  split: z.number().min(0).max(1).optional().describe('Wipe divider fraction from the left. Example: 0.5 is centered.'),
  blend: z.number().min(0).max(1).optional().describe('Opacity of B in blend mode. Example: 0.5 is equal blending.'),
  threshold: z.number().min(0).max(1).optional().describe('Normalized difference threshold used for changed. Example: 0.08.'),
  png: absolutePath.optional().describe('Absolute output path for a comparison PNG. Parent directory must exist.'),
  report: absolutePath.optional().describe('Absolute output path for a standalone HTML comparison report. Parent directory must exist.'),
  fullResolution: z.boolean().optional().describe('Measure same-sized still images at native resolution. Omit for videos.')
};

/** Start the local, stdio-only TwinPeek MCP server. */
export async function serve() {
  const server = new McpServer({ name: 'twinpeek', version: '1.1.0' });
  server.registerTool('twinpeek_compare', {
    title: 'Compare two local images or videos',
    description: 'Compare two local media files, measure changes over time, and optionally write a comparison PNG or offline HTML report. All paths must be absolute and files stay on this computer. Example: {"a":"/home/me/before.webm","b":"/home/me/after.webm","mode":"diff","png":"/home/me/comparison.png"}. For video timing, offset is added to B, so offset:0.5 compares A at 2s with B at 2.5s. Returns peakTime, peakScore, suggestedOffset, confidence, changed, and artifact paths.',
    inputSchema
  }, async options => {
    try {
      const result = await comparePaths(options);
      if (!result || result.schemaVersion !== 1) {
        throw new Error('Comparison engine returned an invalid result.');
      }
      return {
        structuredContent: result,
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }]
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        isError: true,
        content: [{ type: 'text', text: `TwinPeek comparison failed: ${message}` }]
      };
    }
  });
  await server.connect(new StdioServerTransport());
}
