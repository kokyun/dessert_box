import { isAdminRequest } from '../../../lib/auth.js';

export async function onRequestGet({ env, request }) {
  const isAdmin = await isAdminRequest(request, env);
  return Response.json({ isAdmin });
}
