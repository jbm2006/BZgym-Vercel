import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { authorizedStudent, authorizedDocument, validateDocumentFile, mayAccessStudent, exactEmail, fail } from '../../shared/documentAccess.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    if (!(await base44.auth.isAuthenticated())) return Response.json({ error: 'Entre na sua conta.' }, { status: 401 });
    const user = await base44.auth.me();
    if (!user || !['admin', 'personal', 'user', 'assinante'].includes(user.role)) fail(403, 'Sem permissão.');
    if (req.method !== 'POST') fail(405, 'Método não permitido.');
    const input = req.headers.get('content-type')?.includes('multipart/form-data')
      ? Object.fromEntries(await req.formData()) : await req.json();
    const action = input.action;
    const options = { sort: '-created_date', limit: 50, ...(typeof input.cursor === 'string' ? { cursor: input.cursor } : {}) };
    const entities = base44.asServiceRole.entities;
    if (action === 'students') {
      const query = user.role === 'admin' ? { active: { $ne: false } }
        : user.role === 'personal' ? { personal_id: exactEmail(user.email), active: { $ne: false } } : { email: exactEmail(user.email) };
      const page = await entities.Student.filter(query, { ...options, fields: ['name', 'email', 'personal_id', 'active'] });
      if (!page.items.length && !input.cursor && ['user', 'assinante'].includes(user.role)) {
        page.items = [{ id: user.email, email: user.email, name: user.full_name || user.email }];
      }
      return Response.json(page);
    }
    if (action === 'open' || action === 'delete') {
      const document = await authorizedDocument(base44, user, input.id);
      if (action === 'delete') {
        await entities.StudentDocument.delete(document.id);
        return Response.json({ ok: true });
      }
      if (/^https?:\/\//i.test(document.file_url)) return Response.json({ url: document.file_url, legacy_public: true });
      const { signed_url } = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: document.file_url, expires_in: 300 });
      return Response.json({ url: signed_url });
    }
    if (!['list', 'upload', 'create'].includes(action)) fail(400, 'Ação inválida.');
    const student = await authorizedStudent(base44, user, input.studentId || input.student_id);
    if (action === 'list') {
      const owners = [student.id];
      if (student.email && student.email !== student.id) {
        if (user.role !== 'personal') owners.push(student.email, student.email.toLowerCase());
        else {
          const siblings = await entities.Student.filter({ email: exactEmail(student.email) }, { limit: 2, fields: ['email', 'personal_id'] });
          if (!siblings.has_more && siblings.items.every(item => mayAccessStudent(user, item))) owners.push(student.email, student.email.toLowerCase());
        }
      }
      return Response.json(await entities.StudentDocument.filter({ student_id: { $in: owners } }, options));
    }
    if (action === 'upload') {
      const { mime, name } = await validateDocumentFile(input.file);
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file: input.file });
      const upload = await entities.PrivateDocumentUpload.create({ uploader_id: user.id, student_id: student.id, file_uri, file_name: name, mime_type: mime });
      return Response.json({ upload_id: upload.id, file_uri, file_name: name, mime_type: mime });
    }
    if (typeof input.upload_id !== 'string' || input.upload_id.length > 100) fail(400, 'Envie o arquivo pelo formulário.');
    const page = await entities.PrivateDocumentUpload.filter({ id: input.upload_id, uploader_id: user.id, student_id: student.id }, { limit: 1 });
    const upload = page.items[0];
    if (!upload) fail(403, 'Arquivo não pertence a este envio.');
    if (upload.document_id) return Response.json(await authorizedDocument(base44, user, upload.document_id));
    if (!['foto_perfil', 'foto_progresso', 'exame_sangue', 'bioimpedancia', 'raio_x', 'ressonancia', 'atestado_medico', 'outro'].includes(input.document_type)) fail(400, 'Tipo de documento inválido.');
    if (input.document_date && !/^\d{4}-\d{2}-\d{2}$/.test(input.document_date)) fail(400, 'Data inválida.');
    for (const [field, max] of [['title', 250], ['notes', 5000]]) {
      if (input[field] != null && (typeof input[field] !== 'string' || input[field].length > max)) fail(400, 'Texto inválido.');
    }
    const document = await entities.StudentDocument.create({ student_id: student.id, document_type: input.document_type,
      file_url: upload.file_uri, file_name: upload.file_name, mime_type: upload.mime_type, uploader_id: user.id,
      title: input.title || '', ...(input.document_date ? { document_date: input.document_date } : {}), notes: input.notes || '' });
    await entities.PrivateDocumentUpload.update(upload.id, { document_id: document.id });
    return Response.json(document);
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error('studentDocuments failure', error.message);
    return Response.json({ error: status >= 500 ? 'Não foi possível concluir a operação.' : error.message }, { status });
  }
}