import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

const eventCopy = {
  novo_treino: {
    title: 'Novo treino disponível',
    message: 'Seu personal publicou um novo treino para você. Abra o BZ Gym para conferir.'
  },
  evolucao: {
    title: 'Seu treino foi atualizado',
    message: 'Seu personal atualizou seu plano de treino. Abra o BZ Gym para conferir.'
  },
  edicao: {
    title: 'Alteração no seu treino',
    message: 'Seu personal fez uma alteração importante no seu treino. Abra o BZ Gym para conferir.'
  }
};

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'personal'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { studentId, workoutPlanId, eventType, eventKey } = await req.json();
    if (!studentId || !workoutPlanId || !eventCopy[eventType] || !eventKey) {
      return Response.json({ error: 'Dados obrigatórios ausentes' }, { status: 400 });
    }

    const plan = await base44.entities.WorkoutPlan.get(workoutPlanId);
    if (!plan) return Response.json({ error: 'Treino não encontrado' }, { status: 404 });

    const existing = await base44.asServiceRole.entities.Notificacao.filter({ event_key: eventKey }, '-created_date', 1);
    if (existing.length) return Response.json({ ok: true, duplicate: true });

    let student = null;
    try { student = await base44.asServiceRole.entities.Student.get(studentId); } catch (_) {}
    if (!student) {
      const byEmail = await base44.asServiceRole.entities.Student.filter({ email: studentId }, '-created_date', 1);
      student = byEmail[0] || null;
    }
    const recipientEmail = student?.email || (String(studentId).includes('@') ? studentId : '');
    if (!recipientEmail) return Response.json({ error: 'Aluno sem e-mail cadastrado' }, { status: 400 });
    if (![student?.id, student?.email].filter(Boolean).includes(plan.student_id)) {
      return Response.json({ error: 'Treino não pertence ao aluno informado' }, { status: 400 });
    }

    const copy = eventCopy[eventType];
    await base44.asServiceRole.entities.Notificacao.create({
      usuario_id: recipientEmail,
      titulo: copy.title,
      mensagem: copy.message,
      tipo: eventType === 'novo_treino' ? 'treino_novo' : 'treino_atualizado',
      lida: false,
      link_destino: `/MyWorkout?plan=${encodeURIComponent(workoutPlanId)}`,
      icone: 'Dumbbell',
      workout_plan_id: workoutPlanId,
      event_key: eventKey,
      canais: ['interno', 'email', 'whatsapp']
    });

    let emailSent = false;
    try {
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: recipientEmail,
        subject: copy.title,
        body: `${copy.message}\n\nAcesse: https://bzgym.base44.app/MyWorkout?plan=${encodeURIComponent(workoutPlanId)}`
      });
      emailSent = true;
    } catch (_) {}

    return Response.json({ ok: true, internalSent: true, emailSent, whatsappPendingConnection: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}