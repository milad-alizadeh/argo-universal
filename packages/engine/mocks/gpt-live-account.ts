import type { IncomingMessage } from 'node:http';
import { bearerOf, refused, type Reply } from './gpt-live-call-request';

// A voice as the ChatGPT account lists it.
export type ListedAccountVoice = {
  voice: string;
  name?: string;
  description?: string;
  accent?: string;
  preview_url?: string;
};

// A request the fake account was sent, as a test reads it back.
export type AccountRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  token: string | undefined;
  accountId: string | undefined;
};

// What the account keeps of its voice settings, as `/settings/user` reads them.
type KeptSettings = { voice_name?: string; voice_main_language?: string };

type AccountReply =
  | { settings: KeptSettings }
  | { selected: string | null; voices: ListedAccountVoice[] }
  | Record<string, never>;

const json = (body: AccountReply): Reply => ({
  status: 200,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/*
 * A local stand-in for the ChatGPT account's voice settings, as Codex desktop reads and writes them: the account's
 * settings, its voices for a spoken language, and one setting changed at a time.
 */
export class FakeChatGptAccount {
  public readonly requests: AccountRequest[] = [];
  public settings: KeptSettings = {};
  // The voices listed for each spoken language; `*` for any other.
  public readonly voices = new Map<string, ListedAccountVoice[]>([
    [
      '*',
      [
        {
          voice: 'cove',
          name: 'Cove',
          description: 'Composed and direct',
          accent: 'American',
          preview_url: 'https://cdn.example.com/cove.wav',
        },
        { voice: 'glimmer', name: 'Sol', description: 'Savvy and relaxed' },
      ],
    ],
  ]);

  public constructor(private readonly accepts: string[]) {}

  public handles(request: IncomingMessage): boolean {
    return (request.url ?? '').startsWith('/backend-api/settings/');
  }

  public reply(request: IncomingMessage): Reply {
    const url = new URL(request.url ?? '/', 'https://account.invalid');
    const query = Object.fromEntries(url.searchParams);
    const token = bearerOf(request);
    const accountId = request.headers['chatgpt-account-id']?.toString();
    const method = request.method ?? 'GET';
    this.requests.push({ method, path: url.pathname, query, token, accountId });

    if (token === undefined || !this.accepts.includes(token))
      return refused(401, 'unauthorized');

    return this.route(method, url.pathname, query);
  }

  private route(
    method: string,
    path: string,
    query: Record<string, string>,
  ): Reply {
    if (method === 'GET' && path === '/backend-api/settings/user')
      return json({ settings: this.settings });

    if (method === 'GET' && path === '/backend-api/settings/voices')
      return this.listed(query.spoken_language ?? '');

    if (
      method === 'PATCH' &&
      path === '/backend-api/settings/account_user_setting'
    )
      return this.change(query);

    return refused(404, 'not found');
  }

  private listed(language: string): Reply {
    const voices = this.voices.get(language) ?? this.voices.get('*') ?? [];

    return json({ selected: this.settings.voice_name ?? null, voices });
  }

  private change({ feature, value }: Record<string, string>): Reply {
    if (feature === 'voice_name') this.settings.voice_name = value;
    else if (feature === 'voice_main_language')
      this.settings.voice_main_language = value;
    else return refused(400, 'unknown feature');

    return json({});
  }
}
