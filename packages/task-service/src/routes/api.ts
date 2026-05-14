import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db } from '@tg-team-assistant/shared';
import { extractTask } from '../ai';
import { sendApprovalCard } from '../approval';

const API_SECRET = process.env.API_SECRET ?? '';
const API_ENABLED = process.env.API_ENABLED === 'true';

export async function apiRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', async (_req: FastifyRequest, reply: FastifyReply) => {
    if (!API_ENABLED) {
      await reply.code(404).send({ error: 'Not found' });
      return;
    }
    const auth = (_req.headers['authorization'] as string) ?? '';
    if (auth !== `Bearer ${API_SECRET}`) {
      await reply.code(401).send({ error: 'Unauthorized' });
    }
  });

  // POST /api/tasks/submit — submit free-text for AI extraction + approval
  app.post(
    '/tasks/submit',
    async (req: FastifyRequest<{ Body: { text: string; source?: string } }>, reply: FastifyReply) => {
      const { text, source } = req.body;
      if (!text) {
        await reply.code(400).send({ error: 'text is required' });
        return;
      }
      const extracted = await extractTask(text, { source });
      if (!extracted.isTask) {
        await reply.send({ queued: false, reason: 'not_a_task', confidence: extracted.confidence });
        return;
      }
      const approval = await db.taskApproval.create({
        data: {
          title: extracted.title,
          description: extracted.description,
          wsProjectId: extracted.projectId,
          wsProjectName: extracted.projectName,
          wsAssigneeEmail: extracted.assigneeEmail,
          wsAssigneeName: extracted.assigneeName,
          dateEnd: extracted.dateEnd,
          priority: extracted.priority,
          sourceType: 'DM',
          sourceText: text.slice(0, 1000),
          aiConfidence: extracted.confidence,
        },
      });
      await sendApprovalCard(approval);
      await reply.send({ queued: true, approvalId: approval.id });
    },
  );

  // GET /api/tasks/pending
  app.get('/tasks/pending', async (_req: FastifyRequest, reply: FastifyReply) => {
    const tasks = await db.taskApproval.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });
    await reply.send({ tasks });
  });

  // PATCH /api/tasks/:id — update status (approve/reject) or fields
  app.patch(
    '/tasks/:id',
    async (
      req: FastifyRequest<{
        Params: { id: string };
        Body: { status?: 'APPROVED' | 'REJECTED'; title?: string; description?: string };
      }>,
      reply: FastifyReply,
    ) => {
      const id = Number(req.params.id);
      if (isNaN(id)) {
        await reply.code(400).send({ error: 'invalid id' });
        return;
      }

      const task = await db.taskApproval.findUnique({ where: { id } });
      if (!task) {
        await reply.code(404).send({ error: 'not found' });
        return;
      }

      const updated = await db.taskApproval.update({
        where: { id },
        data: {
          ...(req.body.status ? { status: req.body.status, reviewedAt: new Date() } : {}),
          ...(req.body.title ? { title: req.body.title } : {}),
          ...(req.body.description !== undefined ? { description: req.body.description } : {}),
        },
      });

      await reply.send({ ok: true, task: updated });
    },
  );
}
