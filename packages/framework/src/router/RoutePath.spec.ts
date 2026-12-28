import { describe, expect, it } from 'vitest';

import { buildPath, formatUrl, matchPattern, parsePattern, parseUrl, pathSegments } from './RoutePath';

describe('RoutePath', () => {
  describe('parsePattern', () => {
    it('reads static, param and rest segments', () => {
      expect(parsePattern('/mail/:folder/:id')).toEqual([
        { kind: 'static', text: 'mail' },
        { kind: 'param', name: 'folder' },
        { kind: 'param', name: 'id' }
      ]);
      expect(parsePattern('/files/*')).toEqual([{ kind: 'static', text: 'files' }, { kind: 'rest' }]);
    });

    it('treats leading, trailing and doubled slashes as one path', () => {
      expect(pathSegments('//mail//inbox/')).toEqual(['mail', 'inbox']);
    });

    it('rejects a rest that is not last, and an unnamed param', () => {
      expect(() => parsePattern('/files/*/name')).toThrow(/only end a pattern/);
      expect(() => parsePattern('/mail/:')).toThrow(/unnamed/);
    });
  });

  describe('matchPattern', () => {
    const mailItem = parsePattern('/mail/:folder/:id');

    it('captures params when every segment lines up', () => {
      expect(matchPattern(mailItem, pathSegments('/mail/inbox/42'))).toEqual({ folder: 'inbox', id: '42' });
    });

    it('requires an exact length, so a longer path is a different route', () => {
      expect(matchPattern(mailItem, pathSegments('/mail/inbox'))).toBeNull();
      expect(matchPattern(mailItem, pathSegments('/mail/inbox/42/reply'))).toBeNull();
    });

    it('does not match a different static segment', () => {
      expect(matchPattern(parsePattern('/mail'), pathSegments('/mailbox'))).toBeNull();
    });

    it('decodes a param, so a url-encoded id arrives as it was written', () => {
      expect(matchPattern(parsePattern('/tag/:name'), pathSegments('/tag/two%20words'))).toEqual({
        name: 'two words'
      });
    });

    it.each([
      ['/tag/50%', '50%'],
      ['/tag/50%off', '50%off'],
      ['/tag/%', '%'],
      ['/tag/a%20b%', 'a b%'],
      ['/tag/caf%C3', 'caf%C3'],
      ['/tag/%E0%A4%A', '%E0%A4%A']
    ])('gives a param what it can of %s, rather than throwing', (url, name) => {
      expect(matchPattern(parsePattern('/tag/:name'), pathSegments(url))).toEqual({ name });
    });

    it('gives a rest everything left, including nothing', () => {
      const files = parsePattern('/files/*');
      expect(matchPattern(files, pathSegments('/files/a/b/c'))).toEqual({ rest: 'a/b/c' });
      expect(matchPattern(files, pathSegments('/files'))).toEqual({ rest: '' });
    });
  });

  describe('buildPath', () => {
    it('is the inverse of matching', () => {
      expect(buildPath('/mail/:folder/:id', { folder: 'inbox', id: '42' })).toBe('/mail/inbox/42');
    });

    it('encodes a param that would otherwise change the path', () => {
      expect(buildPath('/tag/:name', { name: 'a/b' })).toBe('/tag/a%2Fb');
    });

    it('names the param it was not given', () => {
      expect(() => buildPath('/mail/:id')).toThrow(/needs a 'id' param/);
    });

    it('links to a param cut in the middle of an emoji, which no url can hold', () => {
      expect(buildPath('/tag/:name', { name: 'hi \u{1F600}'.slice(0, 4) })).toBe('/tag/hi%20%EF%BF%BD');
      expect(buildPath('/tag/:name', { name: 'hi \u{1F600}' })).toBe('/tag/hi%20%F0%9F%98%80');
    });
  });

  describe('urls', () => {
    it('splits path from query and decodes both', () => {
      expect(parseUrl('/search?q=two+words&page=2')).toEqual({
        path: '/search',
        query: { q: 'two words', page: '2' }
      });
    });

    it('drops a fragment, which belongs to the shell rather than the router', () => {
      expect(parseUrl('/mail/1#anchor').path).toBe('/mail/1');
    });

    it('leaves a list of values readable, and keeps what would change the parse encoded', () => {
      const url = formatUrl('/team/web/list', { status: 'todo,done', at: 'u1@x:y/z', q: 'a&b=c+d #e' });
      expect(url).toBe('/team/web/list?status=todo,done&at=u1@x:y/z&q=a%26b%3Dc%2Bd%20%23e');
      expect(parseUrl(url).query).toEqual({ status: 'todo,done', at: 'u1@x:y/z', q: 'a&b=c+d #e' });
    });

    it.each([
      ['/?utm=50%off', { utm: '50%off' }],
      ['/?q=100%', { q: '100%' }],
      ['/?100%=q', { '100%': 'q' }],
      ['/?q=%', { q: '%' }],
      ['/?q=%zz%20%41', { q: '%zz A' }],
      ['/?q=%%32%35', { q: '%25' }],
      // An address written in Latin-1, as old pages and mailers do: %E9 is not UTF-8.
      ['/?q=caf%E9+noir&page=2', { q: 'caf%E9 noir', page: '2' }],
      ['/?q=%F0%9F%98%80%F0%9F', { q: '\u{1F600}%F0%9F' }],
      ['/?a=1&b=5%&c=%C3%A9', { a: '1', b: '5%', c: '\u00e9' }]
    ])('reads %s, keeping as written what is not an escape', (url, query) => {
      expect(parseUrl(url)).toEqual({ path: '/', query });
    });

    it('writes a stray % as a url that parses to the same thing from then on', () => {
      const { path, query } = parseUrl('/?utm=50%off');
      const settled = formatUrl(path, query);
      expect(settled).toBe('/?utm=50%25off');
      expect(parseUrl(settled).query).toEqual({ utm: '50%off' });
    });

    it('never throws on an address, and settles in one step, whatever is in it', () => {
      const pieces = ['%', '%2', '%20', '%25', '%C3', '%A9', '%E9', '%F0%9F%98%80', '%80', '%zz', '+', '&', '='];
      pieces.push('?', '/', 'a', 'f0', '\u00e9', '\u{1F600}', '\uD83D', '\uDE00');
      // A small generator with a fixed seed, so a failure is the same failure again.
      let seed = 7;
      const next = (below: number): number => (seed = (seed * 48271) % 2147483647) % below;
      const pattern = parsePattern('/:one/*');
      for (let round = 0; round < 5000; round++) {
        const url = `/${Array.from({ length: next(12) }, () => pieces[next(pieces.length)]).join('')}`;
        const { path, query } = parseUrl(url);
        matchPattern(pattern, pathSegments(path));
        const settled = formatUrl(path, query);
        const again = parseUrl(settled);
        expect(formatUrl(again.path, again.query), url).toBe(settled);
      }
    });

    it('round-trips through formatUrl', () => {
      const { path, query } = parseUrl('/search?q=gesso');
      expect(formatUrl(path, query)).toBe('/search?q=gesso');
    });

    it('normalizes an empty path to the root', () => {
      expect(formatUrl('')).toBe('/');
      expect(parseUrl('').path).toBe('/');
    });
  });
});
