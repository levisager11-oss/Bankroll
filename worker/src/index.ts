// bankroll-rooms: HTTP entry of the online rooms. One Durable Object (Room) per room code.
//   GET /new              → { code }                 a fresh unused code
//   GET /room/:code       → { exists, phase, seats, full }
//   GET /room/:code/ws    → WebSocket into the room (Origin must be allowed)
import { Room, type Env } from './room';
import { corsHeaders, json, originAllowed, randomCode, route } from './http';

export { Room };

interface Info {
  exists: boolean;
  phase: 'lobby' | 'game' | null;
  seats: number;
  full: boolean;
}

function stub(env: Env, code: string) {
  return env.ROOM.get(env.ROOM.idFromName(code.toUpperCase()));
}

async function info(env: Env, code: string): Promise<Info> {
  const res = await stub(env, code).fetch('https://room/info', { headers: { 'X-Room-Code': code } });
  return (await res.json()) as Info;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const cors = corsHeaders(origin, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: origin && originAllowed(origin, env) ? 204 : 403, headers: cors });
    if (request.method !== 'GET') return json({ error: 'method' }, 405, cors);

    const r = route(url.pathname);
    switch (r.kind) {
      case 'new': {
        for (let i = 0; i < 8; i++) {
          const code = randomCode();
          if (!(await info(env, code)).exists) return json({ code }, 200, cors);
        }
        return json({ error: 'busy' }, 503, cors);
      }
      case 'info':
        return json(await info(env, r.code), 200, cors);
      case 'ws': {
        if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'expected websocket' }, 426, cors);
        if (!originAllowed(origin, env)) return new Response('origin not allowed', { status: 403 });
        const headers = new Headers(request.headers);
        headers.set('X-Room-Code', r.code);
        return stub(env, r.code).fetch(new Request('https://room/ws', { headers }));
      }
      case 'debug':
        if (env.DEV !== '1') return json({ error: 'not found' }, 404, cors);
        return stub(env, r.code).fetch('https://room/debug');
      case 'badCode':
        return json({ error: 'bad-code' }, 400, cors);
      default:
        return json({ error: 'not found' }, 404, cors);
    }
  },
} satisfies ExportedHandler<Env>;
