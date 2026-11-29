import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

const schemas = {
  workout: {
    type: 'object',
    properties: {
      workoutPlanName: { type: 'string' }, goal: { type: 'string' }, observations: { type: 'string' },
      days: { type: 'array', items: { type: 'object', properties: {
        dayName: { type: 'string' }, dayOfWeek: { type: 'string' }, muscleGroups: { type: 'array', items: { type: 'string' } },
        exercises: { type: 'array', items: { type: 'object', properties: {
          exerciseName: { type: 'string' }, sets: { type: 'number' }, reps: { type: 'string' }, rest: { type: 'string' }, technique: { type: 'string' }, notes: { type: 'string' }
        } } }
      } } }
    }
  },
  diet: {
    type: 'object',
    properties: {
      planName: { type: 'string' }, totalCalories: { type: 'number' }, observations: { type: 'string' },
      meals: { type: 'array', items: { type: 'object', properties: {
        name: { type: 'string' }, time: { type: 'string' }, calories: { type: 'number' }, foods: { type: 'string' }
      } } }
    }
  }
};

const prompts = {
  workout: 'Analise esta imagem de um plano de treino. Extraia exercícios, séries, repetições, descanso e técnicas. Organize os dias e use dayOfWeek em português.',
  diet: 'Analise esta imagem de um plano alimentar. Extraia refeições, horários, alimentos, quantidades e calorias estimadas.',
  explain: 'Analise esta imagem em português no contexto de fitness e saúde. Se for exercício, explique execução, músculos, erros comuns e dicas; se for tabela, explique o conteúdo.'
};

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'personal'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { mode, fileUrl, extraNote = '' } = await req.json();
    if (!prompts[mode] || typeof fileUrl !== 'string' || !fileUrl.startsWith('https://')) {
      return Response.json({ error: 'Dados inválidos' }, { status: 400 });
    }
    if (typeof extraNote !== 'string' || extraNote.length > 1000) {
      return Response.json({ error: 'Observação inválida' }, { status: 400 });
    }

    const data = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: `${prompts[mode]}${extraNote.trim() ? `\nObservação adicional: ${extraNote.trim()}` : ''}`,
      file_urls: [fileUrl],
      ...(schemas[mode] ? { response_json_schema: schemas[mode] } : {})
    });
    return Response.json({ data });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}