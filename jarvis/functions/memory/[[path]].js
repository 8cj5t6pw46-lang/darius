// Never serve Jarvis' private memory files (jarvis/memory/*) from the public Pages site.
export const onRequest = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
