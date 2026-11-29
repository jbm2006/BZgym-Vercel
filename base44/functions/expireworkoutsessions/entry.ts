import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { expireWorkoutSessions, expiredWorkoutQuery } from '../../shared/workoutFinalization.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') return Response.json({ error: 'Acesso restrito ao administrador.' }, { status: 403 });
    const body = await req.json();
    if (body.dryRun === true) return Response.json({ expired: await base44.asServiceRole.entities.WorkoutSession.count(expiredWorkoutQuery()) });
    const result = await expireWorkoutSessions(base44);
    if (result.failures.length) {
      console.error('Falhas ao finalizar treinos expirados:', result.failures);
      return Response.json(result, { status: 500 });
    }
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: error.status || 500 });
  }
}