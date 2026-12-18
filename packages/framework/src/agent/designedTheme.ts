import { darkTheme, lightTheme, type UiMotion, type UiTheme } from 'gesso-core';

/**
 * A theme an agent asks for: the application's own (`app`), the light or
 * dark one it designs in, or one of its named design themes, `Ink` or
 * `Ink dark` (see `DesignThemes.named`).
 */
export type AgentThemeName = 'app' | 'light' | 'dark' | (string & {});

/** One of an application's named design themes: a light side, and maybe a dark one. */
export interface NamedDesignTheme {
  readonly light: UiTheme;
  readonly dark?: UiTheme;
}

/**
 * The themes an application designs in, when they are not the ones it
 * is drawn in: a design editor's are the project's, and its own chrome
 * is no business of an agent designing that project.
 */
export interface DesignThemes {
  readonly light?: UiTheme;
  readonly dark?: UiTheme;
  /** The motion vocabulary the design is timed by, when it is not the application's own. */
  readonly motion?: UiMotion;
  /**
   * Design themes by name, each with a light and maybe a dark side, for a
   * design drawn in several (a brand's directions, a white-label app's
   * customers). An agent names one as `theme`, alone for its light side or
   * with its side, `Ink dark`. `light` and `dark` above are the ones drawn
   * when it names none.
   */
  readonly named?: Readonly<Record<string, NamedDesignTheme>>;
  /** The name of the named theme `light` and `dark` are the sides of, said with them in an answer. */
  readonly drawn?: string;
}

/** A named theme asked for: its name as the application gives it, and the side, light unless dark is asked. */
function namedAsked(
  asked: string,
  named: DesignThemes['named']
): { readonly name: string; readonly side: 'light' | 'dark' } | null {
  if (named === undefined) {
    return null;
  }
  const words = /^(.*?)\s*\b(light|dark)$/i.exec(asked.trim());
  const nameAsked = (words === null ? asked : words[1]!).trim();
  const names = Object.keys(named);
  const name =
    names.find(each => each === nameAsked) ?? names.find(each => each.toLowerCase() === nameAsked.toLowerCase());
  return name === undefined ? null : { name, side: words?.[2]?.toLowerCase() === 'dark' ? 'dark' : 'light' };
}

/** Why an agent's `theme` names no theme the application has, or null when it names one (or none). */
export function designedThemeProblem(asked: unknown, themes: DesignThemes): string | null {
  if (asked === undefined || asked === 'app' || asked === 'light' || asked === 'dark') {
    return null;
  }
  if (typeof asked === 'string' && namedAsked(asked, themes.named) !== null) {
    return null;
  }
  const names = Object.keys(themes.named ?? {});
  return names.length === 0
    ? `takes theme "light", "dark" or "app", not ${JSON.stringify(asked)}. Leave it out for the one being designed in.`
    : `takes theme "light", "dark", "app" or one of the design's themes, ${names.map(name => JSON.stringify(name)).join(', ')}, alone or with its side ("${names[0]} dark"); not ${JSON.stringify(asked)}. Leave it out for the one being designed in.`;
}

/**
 * The theme an agent's `theme` names, what to call it back, and the
 * colour scheme it is (`app` for the application's own).
 *
 * `light` and `dark` are the application's design themes, or Gesso's
 * where it has none. `app` is the theme the running application is
 * drawn in. A name is one of its named design themes, its light side
 * unless dark is asked. Asked for nothing, an application that has
 * design themes means them, its light one before its dark, since what
 * it is drawn in is not what is being designed; one without them means
 * itself.
 */
export function designedTheme(
  asked: AgentThemeName | undefined,
  themes: DesignThemes,
  appTheme: () => UiTheme | undefined
): {
  readonly theme: UiTheme;
  readonly name: string;
  readonly scheme: 'light' | 'dark' | 'app';
} {
  const said = (side: 'light' | 'dark') => (themes.drawn === undefined ? side : `${themes.drawn} ${side}`);
  const named = asked === undefined ? null : namedAsked(asked, themes.named);
  if (named !== null && asked !== 'light' && asked !== 'dark' && asked !== 'app') {
    const sides = themes.named![named.name]!;
    return {
      theme: named.side === 'dark' ? (sides.dark ?? darkTheme) : sides.light,
      name: `${named.name} ${named.side}`,
      scheme: named.side
    };
  }
  const name =
    asked === 'app' || asked === 'light' || asked === 'dark'
      ? asked
      : themes.light !== undefined
        ? 'light'
        : themes.dark !== undefined
          ? 'dark'
          : 'app';
  if (name === 'dark') {
    return {
      theme: themes.dark ?? darkTheme,
      name: said('dark'),
      scheme: 'dark'
    };
  }
  if (name === 'light') {
    return {
      theme: themes.light ?? lightTheme,
      name: said('light'),
      scheme: 'light'
    };
  }
  return { theme: appTheme() ?? lightTheme, name, scheme: 'app' };
}
