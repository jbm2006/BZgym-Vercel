import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { finalizeWorkoutSession, expireWorkoutSessions } from '../../shared/workoutFinalization.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
    const body = await req.json();
    if (body.action === 'expireMine') {
      const result = await expireWorkoutSessions(base44, { trainerEmail: user.email, user });
      return Response.json(result);
    }
    if (typeof body.sessionId !== 'string' || !body.sessionId || body.sessionId.length > 100) return Response.json({ error: 'Treino inválido.' }, { status: 400 });
    // The helper authorizes the owner and the student before using elevated writes.
    return Response.json(await finalizeWorkoutSession(base44, body.sessionId, { user }));
  } catch (error) {
    return Response.json({ error: error.message }, { status: error.status || 500 });
  }
}