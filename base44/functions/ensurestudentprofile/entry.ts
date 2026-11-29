import { createClientFromRequest } from 'npm:@base44/sdk@0.8.49';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user?.email) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['user', 'recente'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const email = user.email.trim().toLowerCase();
    let linked = null;
    if (user.student_id) {
      try {
        const record = await base44.asServiceRole.entities.Student.get(user.student_id);
        if (record?.email?.trim().toLowerCase() === email) linked = record;
      } catch { /* Fall back to the email lookup. */ }
    }
    const records = await base44.entities.Student.filter({ email: user.email }, 'created_date', 100);
    let student = linked || records.find(record => record.goal) || records[0];
    if (!student) {
      const again = await base44.entities.Student.filter({ email: user.email }, 'created_date', 1);
      student = again[0] || await base44.entities.Student.create({
        name: user.full_name?.trim() || email.split('@')[0], email: user.email, active: false
      });
    }
    return Response.json({ student });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}