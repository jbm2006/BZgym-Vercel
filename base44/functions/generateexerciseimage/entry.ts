import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'personal'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { exerciseName, muscleGroup, description = '', visualDirections = '' } = await req.json();
    if (typeof exerciseName !== 'string' || !exerciseName.trim() || exerciseName.length > 200) {
      return Response.json({ error: 'Exercício inválido' }, { status: 400 });
    }
    if (typeof visualDirections !== 'string' || visualDirections.length > 2000) {
      return Response.json({ error: 'Instruções inválidas' }, { status: 400 });
    }

    const prompt = `Crie uma imagem fitness profissional e didática de uma pessoa executando ${exerciseName}. Grupo muscular principal: ${String(muscleGroup || 'não informado').slice(0, 80)}. Observações técnicas: ${String(description).slice(0, 500)}. Direções visuais adicionais: ${visualDirections}. Academia moderna, anatomia e alinhamento biomecânico corretos, movimento fácil de interpretar, sem texto, sem logotipos, sem membros extras.`;
    const data = await base44.asServiceRole.integrations.Core.GenerateImage({ prompt });
    return Response.json({ data });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}