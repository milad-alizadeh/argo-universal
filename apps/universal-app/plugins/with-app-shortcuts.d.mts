export declare const startConversationPath: string;

export declare function linkScheme(
  scheme: string | string[] | undefined,
): string;

export declare function intentSource(
  source: string,
  scheme: string | string[] | undefined,
): string;

declare function withAppShortcuts<Config>(config: Config): Config;

export default withAppShortcuts;
