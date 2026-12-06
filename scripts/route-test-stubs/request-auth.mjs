export async function authenticateApiRequest(request) {
  const fakes = globalThis.__fakes;
  if (!request.headers.get('authorization')) return null;
  return { supabase: fakes.client(), user: { id: fakes.userId }, method: 'bearer' };
}
