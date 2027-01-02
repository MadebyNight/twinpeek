import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { comparePaths } from './engine.mjs';
import { prepareProfileComparison } from './ci.mjs';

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
  profile: absolutePath.optional().describe('Absolute path to an event profile JSON. Uses exact comparison and calibrates against its separate normal control. Sets offset, frame window and threshold; omit conflicting options. Output files are optional.'),
  png: absolutePath.optional().describe('Absolute output path for a comparison PNG. Parent directory must exist.'),
  report: absolutePath.optional().describe('Absolute output path for a standalone HTML comparison report. Parent directory must exist.'),
  exact: z.boolean().optional().describe('Measure native RGB for every overlapping frame. Requires equal dimensions and matching constant frame rates for videos. Includes coverage, firstChangedFrame, peakBounds, PSNR and SSIM.'),
  startFrame: z.number().int().nonnegative().optional().describe('Exact video: first absolute frame on A to check, inclusive. Use with endFrame for a window.'),
  endFrame: z.number().int().positive().optional().describe('Exact video: stop before this absolute frame on A, exclusive.'),
  vmaf: z.boolean().optional().describe('Also measure VMAF with local FFmpeg, ffprobe and libvmaf. Requires exact videos. A is the reference.'),
  fullResolution: z.boolean().optional().describe('Measure same-sized still images at native resolution. Omit for videos.')
};

/** Start the local, stdio-only TwinPeek MCP server. */
export async function serve() {
  const server = new McpServer({ name: 'twinpeek', version: '1.2.1' });
  server.registerTool('twinpeek_compare', {
    title: 'Compare two local images or videos',
    description: 'Compare local media, optionally writing PNG or offline HTML. Default preview can miss changes. For verification use exact:true and inspect verdict, findings and coverage. A profile JSON automatically aligns original video frames by a named event, calibrates against a separate normal recording, and uses exact mode. It does not require output paths. All paths must be absolute. Example: {"a":"/home/me/before.webm","b":"/home/me/after.webm","profile":"/home/me/event.json"}.',
    inputSchema
  }, async options => {
    try {
      const settings = await prepareProfileComparison(options);
      const result = await comparePaths(settings);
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
