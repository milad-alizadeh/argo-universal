import { VoiceLanguage, type VoiceOption } from '@repo/contracts';
import { createRejectionCounter } from '@repo/machine-log';
import { z } from 'zod';
import type { AccountVoices } from '../provider';

/*
 * The voice and the spoken language the person's ChatGPT account keeps, read and written as Codex desktop does
 * (ADR-0064; ChatGPT.app 26.1120.50957, docs/research/gpt-live-voice-accent.md section 0). ChatGPT and Codex share them.
 */

// Codex desktop lists its realtime voices in this mode.
const voiceMode = 'wingman';

// Three account voice names are older names of realtime voices; Codex desktop maps them both ways.
const realtimeNames = [
  { account: 'fathom', realtime: 'arbor' },
  { account: 'glimmer', realtime: 'sol' },
  { account: 'orbit', realtime: 'spruce' },
];

export const realtimeVoiceOf = (account: string): string =>
  realtimeNames.find((name) => name.account === account)?.realtime ?? account;

export const accountVoiceOf = (realtime: string): string =>
  realtimeNames.find((name) => name.realtime === realtime)?.account ?? realtime;

const AccountSettings = z.object({
  settings: z
    .object({
      voice_main_language: z.string().nullish(),
    })
    .optional(),
});

const ListedVoice = z.object({
  voice: z.string().min(1),
  name: z.string().min(1).nullish(),
  description: z.string().nullish(),
  accent: z.string().nullish(),
  preview_url: z.url().nullish(),
});

const AccountVoiceList = z.object({
  selected: z.string().min(1).nullish(),
  voices: z.array(ListedVoice),
});

type ListedVoice = z.infer<typeof ListedVoice>;

function optionOf(listed: ListedVoice): VoiceOption {
  const option: VoiceOption = {
    id: realtimeVoiceOf(listed.voice),
    label: listed.name ?? listed.voice,
  };

  if (listed.description) option.description = listed.description;

  if (listed.accent) option.accent = listed.accent;

  if (listed.preview_url) option.previewUrl = listed.preview_url;

  return option;
}

// The account's chosen voice when it is listed, else the first, as Codex desktop picks the voice it shows.
function effectiveVoice(
  selected: string | null | undefined,
  voices: VoiceOption[],
): string | null {
  const chosen = selected ? realtimeVoiceOf(selected) : undefined;

  return (voices.find(({ id }) => id === chosen) ?? voices[0])?.id ?? null;
}

const AccessClaims = z.object({
  'https://api.openai.com/auth': z
    .object({ chatgpt_account_id: z.string().min(1).optional() })
    .optional(),
});

// The account a ChatGPT token belongs to, from its own claims; the token is never checked or kept here.
function accountIdOf(token: string): string | undefined {
  const payload = token.split('.')[1];

  if (!payload) return undefined;

  try {
    const claims = AccessClaims.parse(
      JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
    );

    return claims['https://api.openai.com/auth']?.chatgpt_account_id;
  } catch {
    return undefined;
  }
}

function headersOf(token: string): Headers {
  const headers = new Headers({
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  });

  const accountId = accountIdOf(token);

  if (accountId) headers.set('ChatGPT-Account-ID', accountId);

  return headers;
}

// Account replies and settings Argo does not recognise, reported and counted (CODING_STANDARDS.md, Adapters).
const rejections = createRejectionCounter('ChatGPT account');

// The account's language when Codex desktop lists it; any other is reported and read as Auto-detect.
function languageOf(kept: string | null | undefined): VoiceLanguage {
  if (!kept) return 'auto';

  const language = VoiceLanguage.safeParse(kept);

  if (language.success) return language.data;

  rejections.report('an unrecognised language', kept);

  return 'auto';
}

// The person's ChatGPT account, at `base` (`https://chatgpt.com/backend-api`), on a token asked for each time.
export class ChatGptAccount {
  public constructor(
    private readonly base: string,
    private readonly token: () => Promise<string>,
  ) {}

  public async voices(locale: string): Promise<AccountVoices> {
    const token = await this.token();
    const language = await this.language(token);

    const listed = await this.read(
      token,
      {
        path: '/settings/voices',
        query: {
          spoken_language: language === 'auto' ? locale : language,
          voice_mode: voiceMode,
        },
      },
      AccountVoiceList,
    );

    const voices = listed.voices.map(optionOf);

    return { voice: effectiveVoice(listed.selected, voices), language, voices };
  }

  public chooseVoice(voice: string): Promise<void> {
    return this.write('voice_name', accountVoiceOf(voice));
  }

  public chooseLanguage(language: VoiceLanguage): Promise<void> {
    return this.write('voice_main_language', language);
  }

  private async language(token: string): Promise<VoiceLanguage> {
    const read = await this.read(
      token,
      { path: '/settings/user' },
      AccountSettings,
    );

    return languageOf(read.settings?.voice_main_language);
  }

  private async read<T>(
    token: string,
    { path, query = {} }: { path: string; query?: Record<string, string> },
    schema: z.ZodType<T>,
  ): Promise<T> {
    const response = await fetch(this.urlOf(path, query), {
      headers: headersOf(token),
    });

    if (!response.ok)
      throw new Error(`ChatGPT refused ${path} (${response.status}).`);

    const read = schema.safeParse(await response.json());

    if (read.success) return read.data;

    rejections.report(`an unrecognised reply to ${path}`, read.error.issues);
    throw new Error(`ChatGPT answered ${path} in a form Argo does not read.`);
  }

  private async write(feature: string, value: string): Promise<void> {
    const response = await fetch(
      this.urlOf('/settings/account_user_setting', { feature, value }),
      { method: 'PATCH', headers: headersOf(await this.token()) },
    );

    if (!response.ok)
      throw new Error(
        `ChatGPT did not keep the ${feature} (${response.status}).`,
      );
  }

  private urlOf(path: string, query: Record<string, string>): string {
    const url = new URL(`${this.base}${path}`);

    url.search = new URLSearchParams(query).toString();

    return url.toString();
  }
}
