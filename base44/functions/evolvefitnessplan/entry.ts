import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

const workoutSchema = { type: 'object', properties: {
  nomeNovoCiclo: { type: 'string' }, objetivo: { type: 'string' }, divisao: { type: 'string' }, resumoExecutivo: { type: 'string' }, estrategiaNovoCiclo: { type: 'string' }, alertas: { type: 'array', items: { type: 'string' } },
  treinos: { type: 'array', items: { type: 'object', properties: {
    treinoBaseId: { type: 'string' }, nomeNovoTreino: { type: 'string' }, day_of_week: { type: 'string' }, foco: { type: 'string' },
    exercicios: { type: 'array', items: { type: 'object', properties: {
      exercise_name: { type: 'string' }, series: { type: 'number' }, repeticoes: { type: 'string' }, descanso: { type: 'number' }, rir: { type: 'string' }, cadencia: { type: 'string' }, tecnicaAvancada: { type: 'string' }, acao: { type: 'string' }, motivo: { type: 'string' }, exercicioAntigoRelacionado: { type: 'string' }, cargaSugerida: { type: 'number' }, confiancaCarga: { type: 'string' }, baseEstimativaCarga: { type: 'string' }, observacoes: { type: 'string' }
    } } }
  } } }
} };

const dietSchema = { type: 'object', properties: {
  nomeNovaDieta: { type: 'string' }, objetivo: { type: 'string' }, resumoExecutivo: { type: 'string' }, estrategiaNovaDieta: { type: 'string' }, alertas: { type: 'array', items: { type: 'string' } },
  meals: { type: 'array', items: { type: 'object', properties: {
    name: { type: 'string' }, time: { type: 'string' }, foods: { type: 'array', items: { type: 'object', properties: {
      name: { type: 'string' }, quantity: { type: 'number' }, unit: { type: 'string' }, calories: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' }, acao: { type: 'string' }, motivo: { type: 'string' }, alimentoAntigoRelacionado: { type: 'string' }, confiancaEquivalencia: { type: 'string' }, baseEquivalencia: { type: 'string' }
    } } }
  } } }
} };

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'personal', 'assinante', 'user'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { kind, payload } = await req.json();
    if (!['workout', 'diet'].includes(kind) || !payload || typeof payload !== 'object') {
      return Response.json({ error: 'Dados inválidos' }, { status: 400 });
    }
    const context = JSON.stringify(payload);
    if (context.length > 80000) return Response.json({ error: 'Dados muito extensos' }, { status: 400 });

    const prompt = kind === 'workout'
      ? `Você é especialista em periodização, hipertrofia e progressão de cargas. Evolua somente os treinos informados. Nunca use dados de outro aluno. Preserve cargas quando o exercício for o mesmo; para exercício novo, estime conservadoramente e informe confiança. Retorne a nova evolução estruturada. Dados: ${context}`
      : `Você é assistente de nutrição esportiva. Evolua somente a dieta informada, sem prescrever tratamento, medicamento, substância controlada ou dieta extrema. Preserve o que funcionou e troque baixa adesão por equivalentes comuns e práticos, informando confiança. Dados: ${context}`;

    const data = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      response_json_schema: kind === 'workout' ? workoutSchema : dietSchema
    });
    return Response.json({ data });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}