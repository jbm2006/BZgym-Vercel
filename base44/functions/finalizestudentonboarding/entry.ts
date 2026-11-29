import { createClientFromRequest } from 'npm:@base44/sdk@0.8.49';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const { studentId } = await req.json();
    if (typeof studentId !== 'string' || !studentId) return Response.json({ error: 'Invalid student' }, { status: 400 });
    const students = await base44.entities.Student.filter({ email: user.email }, '-created_date', 20);
    const student = students.find(record => record.id === studentId);
    if (!student?.goal) return Response.json({ error: 'Student registration incomplete' }, { status: 403 });
    if (!['recente', 'user'].includes(user.role)) return Response.json({ error: 'Invalid account role' }, { status: 403 });
    if (user.role === 'recente') await base44.asServiceRole.entities.User.update(user.id, { role: 'user', student_id: student.id, account_type: 'aluno' });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}