import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

const macroSchema = { type: 'object', properties: {
  food: { type: 'string' }, portion: { type: 'string' },
  per100g: { type: 'object', properties: { calories: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' }, fiber: { type: 'number' } } },
  perPortion: { type: 'object', properties: { calories: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' }, fiber: { type: 'number' } } },
  portionGrams: { type: 'number' }
} };

const recipeSchema = { type: 'object', properties: { recipes: { type: 'array', items: { type: 'object', properties: {
  name: { type: 'string' }, ingredients: { type: 'array', items: { type: 'string' } }, preparation: { type: 'string' }, calories: { type: 'number' }, protein_g: { type: 'number' }, carbs_g: { type: 'number' }, fat_g: { type: 'number' }
} } } } };

const substituteSchema = { type: 'object', properties: { foods: { type: 'array', items: { type: 'object', properties: {
  name: { type: 'string' }, category: { type: 'string' }, calories_per_100g: { type: 'number' }, protein_per_100g: { type: 'number' }, carbs_per_100g: { type: 'number' }, fat_per_100g: { type: 'number' }, fiber_per_100g: { type: 'number' }, serving_size_g: { type: 'number' }
} } } } };

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json();
    let prompt = '';
    let responseJsonSchema;

    if (body.operation === 'macros') {
      const query = String(body.query || '').trim().slice(0, 200);
      if (!query) return Response.json({ error: 'Alimento obrigatório' }, { status: 400 });
      prompt = `Informe macronutrientes realistas de "${query}" por 100g e por uma porção típica brasileira. Retorne apenas os dados solicitados.`;
      responseJsonSchema = macroSchema;
    } else if (body.operation === 'recipes') {
      const foods = Array.isArray(body.foods) ? body.foods.slice(0, 100).map(value => String(value).slice(0, 120)) : [];
      if (!foods.length) return Response.json({ error: 'Alimentos obrigatórios' }, { status: 400 });
      prompt = `Crie 3 receitas simples em português usando exclusivamente combinações destes alimentos e quantidades: ${foods.join(', ')}. Pode usar água e temperos sem calorias. Informe preparo curto e macros aproximados.`;
      responseJsonSchema = recipeSchema;
    } else if (body.operation === 'substitutes') {
      const foodName = String(body.foodName || '').slice(0, 120);
      const target = body.target || {};
      const existing = Array.isArray(body.existingFoods) ? body.existingFoods.slice(0, 80).map(value => String(value).slice(0, 100)) : [];
      if (!foodName) return Response.json({ error: 'Alimento obrigatório' }, { status: 400 });
      prompt = `Sugira 6 alimentos comuns no Brasil para substituir ${foodName}, evitando: ${existing.join(', ')}. Meta por 100g: ${Number(target.calories || 0)} kcal, ${Number(target.protein || 0)}g proteína, ${Number(target.carbs || 0)}g carboidratos e ${Number(target.fat || 0)}g gordura.`;
      responseJsonSchema = substituteSchema;
    } else {
      return Response.json({ error: 'Operação inválida' }, { status: 400 });
    }

    const data = await base44.asServiceRole.integrations.Core.InvokeLLM({ prompt, response_json_schema: responseJsonSchema });
    return Response.json({ data });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}