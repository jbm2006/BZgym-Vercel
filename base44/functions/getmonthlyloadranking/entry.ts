import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
    const roleKey = String(user.role || 'user').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s-]+/g, '_');
    const aliases = { admin: 'admin', administrador: 'admin', administrator: 'admin', personal: 'personal', personal_trainer: 'personal', professor: 'personal', trainer: 'personal', user: 'user', aluno: 'user', student: 'user' };
    const role = aliases[roleKey];
    if (!role) return Response.json({ error: 'Acesso não permitido.' }, { status: 403 });
    const payload = await req.json();
    const offset = payload.offset ?? 0;
    if (!Number.isInteger(offset) || offset < 0) return Response.json({ error: 'Página inválida.' }, { status: 400 });
    const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    const year = Number(month.find(p => p.type === 'year').value);
    const index = Number(month.find(p => p.type === 'month').value) - 1;
    const date = delta => new Date(Date.UTC(year, index + delta, 1)).toISOString().slice(0, 10);
    const start = date(0), previousStart = date(-1), end = date(1);
    // Explicitly shared leaderboard: expose only display names, photos and derived scores,
    // never private student profiles or workout records to other students.
    const entities = base44.asServiceRole.entities;
    const aggregate = async (from, to) => {
      const query = { date: { $gte: from, $lt: to }, max_load_kg: { $gt: 0 } };
      const result = await entities.WorkoutLog.aggregate({ query, groupBy: ['student_id', 'exercise_name'], max: 'max_load_kg', limit: 1000 });
      if (!result.truncated) return result.rows;
      // Stream overflow pages into grouped maxima; never keep all workout records.
      const maxima = new Map();
      let cursor;
      do {
        const page = await entities.WorkoutLog.filter(query, { sort: 'id', limit: 500, fields: ['student_id', 'exercise_name', 'max_load_kg'], ...(cursor ? { cursor } : {}) });
        for (const log of page.items) {
          const key = JSON.stringify([log.student_id, log.exercise_name]);
          const existing = maxima.get(key);
          const load = Number(log.max_load_kg);
          if (Number.isFinite(load) && load > (existing?.max_max_load_kg || 0)) maxima.set(key, { student_id: log.student_id, exercise_name: log.exercise_name, max_max_load_kg: load });
        }
        cursor = page.has_more ? page.next_cursor : null;
      } while (cursor);
      return [...maxima.values()];
    };
    const previous = await aggregate(previousStart, start);
    const current = await aggregate(start, end);
    const refs = [...new Set([...previous, ...current].map(row => row.student_id).filter(Boolean))];
    const byRef = new Map();
    const byOwner = new Map();
    for (let i = 0; i < refs.length; i += 100) {
      const batch = refs.slice(i, i + 100);
      let cursor;
      do {
        const page = await entities.Student.filter({ $or: [{ id: { $in: batch } }, { email: { $in: batch } }] }, { sort: '-created_date', limit: 100, fields: ['name', 'email', 'photo_url', 'created_date'], ...(cursor ? { cursor } : {}) });
        for (const student of page.items) {
          const email = student.email?.trim().toLowerCase();
          const owner = email || student.id;
          const existing = byOwner.get(owner);
          if (!existing || student.created_date > existing.created_date) byOwner.set(owner, student);
          byRef.set(student.id, owner);
          if (student.email) byRef.set(student.email, owner);
          if (email) byRef.set(email, owner);
        }
        cursor = page.has_more ? page.next_cursor : null;
      } while (cursor);
    }
    const merge = rows => {
      const result = new Map();
      for (const row of rows) {
        const owner = byRef.get(row.student_id) || byRef.get(String(row.student_id).toLowerCase());
        const exercise = String(row.exercise_name || '').trim().toLocaleLowerCase('pt-BR');
        const load = Number(row.max_max_load_kg);
        if (!owner || !exercise || !Number.isFinite(load) || load <= 0) continue;
        if (!result.has(owner)) result.set(owner, new Map());
        const exercises = result.get(owner);
        exercises.set(exercise, Math.max(exercises.get(exercise) || 0, load));
      }
      return result;
    };
    const oldLoads = merge(previous), newLoads = merge(current);
    const myOwner = byRef.get(user.student_id || user.data?.student_id) || byRef.get(user.email) || byRef.get(user.email?.toLowerCase());
    const entries = [];
    let myStatus = 'sem_base';
    for (const [owner, exercises] of newLoads) {
      let score = 0, maxGain = 0, comparable = 0;
      for (const [exercise, load] of exercises) {
        const baseline = oldLoads.get(owner)?.get(exercise);
        if (!baseline || baseline <= 0) continue;
        comparable++;
        const gain = Math.max(0, load - baseline);
        score += gain / baseline * 100;
        maxGain = Math.max(maxGain, gain);
      }
      if (owner === myOwner && comparable) myStatus = score > 0 ? 'classificado' : 'sem_progresso';
      if (score <= 0) continue;
      const student = byOwner.get(owner);
      entries.push({ student_id: student.id, name: student.name || 'Aluno', photo_url: /^https?:\/\//i.test(student.photo_url || '') ? student.photo_url : '', progression_percent: score, max_gain_kg: maxGain, is_me: owner === myOwner });
    }
    entries.sort((a, b) => b.progression_percent - a.progression_percent || b.max_gain_kg - a.max_gain_kg || a.name.localeCompare(b.name, 'pt-BR') || a.student_id.localeCompare(b.student_id));
    const ranked = entries.map((entry, i) => ({ ...entry, position: i + 1 }));
    const limit = 50;
    return Response.json({ month: start.slice(0, 7), previous_month: previousStart.slice(0, 7), total: ranked.length, top_three: ranked.slice(0, 3), items: ranked.slice(offset, offset + limit), next_offset: offset + limit < ranked.length ? offset + limit : null, my_entry: ranked.find(entry => entry.is_me) || null, my_status: myStatus, is_student: ['user', 'aluno', 'student'].includes(role) });
  } catch (error) {
    console.error('getMonthlyLoadRanking failed', error);
    return Response.json({ error: error.message || 'Não foi possível carregar o ranking.' }, { status: 500 });
  }
}