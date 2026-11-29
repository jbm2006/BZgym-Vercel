import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(e => e.status === 401 ? null : Promise.reject(e));
    if (!user) return Response.json({error:'Entre na sua conta.'}, {status:401});
    const b = await req.json().catch(() => ({}));
    const e = base44.asServiceRole.entities;
    const personal = user.role === 'personal';
    const student = user.role === 'user';
    if (!personal && !student) return Response.json({error:'Acesso restrito.'}, {status:403});
    if (b.action === 'list') {
      const page = await e.ExerciseFeedback.filter(personal ? {personal_email:user.email} : {student_email:user.email}, {sort:'-created_date',limit:40,...(typeof b.cursor === 'string' ? {cursor:b.cursor} : {})});
      const ids = [...new Set(page.items.map(x => x.student_id))];
      const pupils = ids.length ? (await e.Student.filter({id:{$in:ids}}, {limit:40})).items : [];
      const items = page.items.flatMap(x => {
        const s = pupils.find(s => s.id === x.student_id);
        if (!s || s.personal_id !== x.personal_email || s.email !== x.student_email || (personal ? s.personal_id !== user.email : s.email !== user.email)) return [];
        return [{...x, student_name:s.name, student_photo:s.photo_url || ''}];
      });
      return Response.json({...page,items});
    }
    if (b.action === 'save') {
      if (!student || typeof b.planId !== 'string' || !Number.isInteger(b.exerciseIndex) || typeof b.message !== 'string' || !b.message.trim() || b.message.length > 1000) return Response.json({error:'Parecer inválido.'},{status:400});
      const plan = (await e.WorkoutPlan.filter({id:b.planId},{limit:1})).items[0];
      if (!plan) return Response.json({error:'Treino não encontrado.'},{status:404});
      const pupils = (await e.Student.filter({email:user.email},{limit:100})).items;
      const pupil = pupils.find(s => (plan.student_id === s.id || plan.student_id === s.email) && s.personal_id && s.personal_id === plan.personal_id);
      const exercise = plan.exercises?.[b.exerciseIndex];
      if (!pupil || !exercise) return Response.json({error:'Sem acesso a este exercício.'},{status:403});
      const item = await e.ExerciseFeedback.create({student_id:pupil.id,student_email:user.email,personal_email:pupil.personal_id,workout_plan_id:plan.id,workout_name:plan.name,exercise_index:b.exerciseIndex,exercise_name:exercise.exercise_name,message:b.message.trim()});
      return Response.json({item});
    }
    if (!personal || !['reply','delete'].includes(b.action) || typeof b.id !== 'string') return Response.json({error:'Ação não permitida.'},{status:403});
    const item = (await e.ExerciseFeedback.filter({id:b.id,personal_email:user.email},{limit:1})).items[0];
    if (!item) return Response.json({error:'Parecer não encontrado.'},{status:404});
    const pupil = (await e.Student.filter({id:item.student_id,personal_id:user.email,email:item.student_email},{limit:1})).items[0];
    if (!pupil) return Response.json({error:'Aluno não vinculado a este personal.'},{status:403});
    const plan = (await e.WorkoutPlan.filter({id:item.workout_plan_id},{limit:1})).items[0];
    if (plan && (plan.personal_id !== user.email || ![pupil.id,pupil.email].includes(plan.student_id))) return Response.json({error:'Treino não vinculado a este aluno e personal.'},{status:403});
    if (b.action === 'delete') { await e.ExerciseFeedback.delete(item.id); return Response.json({success:true}); }
    if (typeof b.reply !== 'string' || !b.reply.trim() || b.reply.length > 2000) return Response.json({error:'Escreva uma resposta de até 2000 caracteres.'},{status:400});
    const reply = b.reply.trim();
    await e.ExerciseFeedback.update(item.id,{reply,replied_at:new Date().toISOString()});
    await e.Notificacao.create({usuario_id:item.student_email,titulo:'Seu personal respondeu ao parecer',mensagem:`${item.workout_name} • ${item.exercise_name}: ${reply}`,tipo:'mensagem',lida:false,link_destino:'/MyWorkout?pareceres=1',workout_plan_id:item.workout_plan_id});
    return Response.json({success:true});
  } catch(error) { return Response.json({error:error.message},{status:500}); }
}