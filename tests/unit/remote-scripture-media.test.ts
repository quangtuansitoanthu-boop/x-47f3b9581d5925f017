import { expect, it, vi } from 'vitest';
import { readPublicMedia } from '$lib/server/http/public-media';
import type { R2BucketLike } from '$lib/server/cloudflare-context';

it('serves the public scripture catalog and immutable editions directly from R2', async () => {
  const get = vi.fn(async (_key: string) => ({ size: 2, body: new Response('{}').body }));
  const bucket = { get } as unknown as R2BucketLike;
  const manifest = await readPublicMedia(new Request('https://example.test'), 'scriptures/catalog-v1.json', bucket);
  expect(manifest.status).toBe(200);
  expect(manifest.headers.get('cache-control')).toBe('public, max-age=300');
  expect(await manifest.json()).toEqual({});
  for (const key of [`scriptures/packs/${'a'.repeat(64)}.json`, `scriptures/covers/${'b'.repeat(64)}.webp`, `scriptures/images/${'c'.repeat(64)}.webp`]) {
    const response = await readPublicMedia(new Request('https://example.test'), key, bucket);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('content-length')).toBe('2');
    await response.body?.cancel();
  }
  expect(get.mock.calls.map(call => call[0])).toHaveLength(4);
});

it.each(['scriptures/private.json', 'scriptures/packs/a.json', `scriptures/packs/${'A'.repeat(64)}.json`, 'scriptures/../private.json', `scriptures/images/${'a'.repeat(64)}.svg`])('rejects unapproved scripture keys before reading R2: %s', async key => {
  const get = vi.fn();
  expect((await readPublicMedia(new Request('https://example.test'), key, { get } as unknown as R2BucketLike)).status).toBe(404);
  expect(get).not.toHaveBeenCalled();
});
