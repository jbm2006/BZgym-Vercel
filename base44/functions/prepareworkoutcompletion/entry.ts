import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { workoutCompletionSummary } from '../../shared/workoutCompletionSummary.ts';
const escape = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(e => e.status === 401 ? null : Promise.reject(e));
    if (!user) return Response.json({error:'Não autorizado.'},{status:401});
    if (user.role !== 'admin') return Response.json({error:'Somente a automação administrativa.'},{status:403});
    const b = await req.json().catch(() => ({}));
    if (typeof b.sessionId !== 'string' || !/^[a-f\d]{24}$/i.test(b.sessionId)) return Response.json({error:'Sessão inválida.'},{status:400});
    const e = base44.asServiceRole.entities;
    const session = (await e.WorkoutSession.filter({id:b.sessionId},{limit:1})).items[0];
    if (!session || session.status !== 'completed' || session.finalization_reason !== 'manual') return Response.json({send:false});
    const plan = (await e.WorkoutPlan.filter({id:session.workout_plan_id},{limit:1})).items[0];
    if (!plan) return Response.json({send:false,reason:'Treino não encontrado.'});
    const pupil = (await e.Student.filter({$or:[{id:session.student_id},{email:session.student_id}]},{limit:10})).items.find(s => [s.id,s.email].includes(plan.student_id));
    if (!pupil?.email) return Response.json({send:false,reason:'Aluno sem vínculo ou e-mail.'});
    const actors = await e.User.filter({email:session.trainer_email},'-created_date',1);
    const actor = actors[0];
    if (!actor || !(actor.role === 'admin' || actor.email === pupil.email || (actor.role === 'personal' && actor.email === pupil.personal_id && actor.email === plan.personal_id))) return Response.json({send:false,reason:'Responsável pela finalização inválido.'});
    const recipients = await e.User.filter({email:pupil.email},'-created_date',1);
    const recipient = recipients[0];
    const summary = workoutCompletionSummary(session,plan);
    const event_key = `workout-completed:${session.id}`;
    if (b.dryRun !== true) {
      const existing = (await e.Notificacao.filter({event_key,usuario_id:pupil.email},{limit:1})).items[0];
      if (!existing) await e.Notificacao.create({usuario_id:pupil.email,titulo:'Treino finalizado',mensagem:`${plan.name} foi finalizado. Parabéns pelo esforço!${summary.hasWarnings ? ' Há pendências no preenchimento; confira o resumo enviado por e-mail.' : ''}`,tipo:'sistema',lida:false,link_destino:'/Progress',workout_plan_id:plan.id,event_key});
    }
    return Response.json({send:!!recipient,to:recipient?.email || '',variables:{first_name:escape((pupil.name || recipient?.full_name || 'Atleta').split(' ')[0]),workout_name:escape(plan.name),summary:summary.summary,volume:summary.volume,warnings:summary.warnings},hasWarnings:summary.hasWarnings,dryRun:b.dryRun === true});
  } catch(error) { return Response.json({error:error.message},{status:500}); }
}