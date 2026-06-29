import { FastifyInstance } from 'fastify';
import { db } from '@tg-team-assistant/shared';
import { sendApprovalMessage } from '../services/approval';
import { createTask } from '../services/worksection';
import { config } from '../config';

export async function apiRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', async (req, reply) => {
    if (!config.apiEnabled) {
      reply.code(404).send({ error: 'Not found' });
      return;
    }
    const auth = (req.headers['authorization'] as string) ?? '';
    if (auth !== `Bearer ${config.apiSecret}`) {
      reply.code(401).send({ error: 'Unauthorized' });
    }
  });

  // POST /api/tasks/submit — create a pending task and send to admin
  app.post('/tasks/submit', async (req, reply) => {
    const body = req.body as {
      title: string;
      description?: string;
      wsProjectId?: string;
      wsProjectName?: string;
      wsAssigneeEmail?: string;
      wsAssigneeName?: string;
      dateEnd?: string;
      priority?: number;
      sourceText?: string;
    };

    if (!body?.title) {
      return reply.code(400).send({ error: 'title is required' });
    }

    const approval = await db.taskApproval.create({
      data: {
        title: body.title,
        description: body.description,
        wsProjectId: body.wsProjectId,
        wsProjectName: body.wsProjectName,
        wsAssigneeEmail: body.wsAssigneeEmail,
        wsAssigneeName: body.wsAssigneeName,
        dateEnd: body.dateEnd,
        priority: body.priority,
        sourceType: 'DM',
        sourceText: body.sourceText ?? body.title,
      },
    });

    void sendApprovalMessage(approval.id);
    reply.send({ ok: true, id: approval.id });
  });

  // GET /api/tasks/pending
  app.get('/tasks/pending', async (_req, reply) => {
    const tasks = await db.taskApproval.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    reply.send({ tasks });
  });

  // PATCH /api/tasks/:id — update fields or approve/reject
  app.patch('/tasks/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const taskId = parseInt(id, 10);
    if (isNaN(taskId)) return reply.code(400).send({ error: 'Invalid id' });

    const body = req.body as {
      title?: string;
      description?: string;
      wsProjectId?: string;
      wsProjectName?: string;
      wsAssigneeEmail?: string;
      wsAssigneeName?: string;
      dateEnd?: string;
      priority?: number;
      action?: 'approve' | 'reject';
    };

    const task = await db.taskApproval.findUnique({ where: { id: taskId } });
    if (!task) return reply.code(404).send({ error: 'Not found' });

    if (body.action === 'approve') {
      const projectId = body.wsProjectId ?? task.wsProjectId;
      if (!projectId) return reply.code(400).send({ error: 'wsProjectId required to approve' });

      await createTask({
        title: body.title ?? task.title,
        description: body.description ?? task.description ?? undefined,
        wsProjectId: projectId,
        wsAssigneeEmail: body.wsAssigneeEmail ?? task.wsAssigneeEmail ?? undefined,
        dateEnd: body.dateEnd ?? task.dateEnd ?? undefined,
        priority: body.priority ?? task.priority ?? undefined,
      });

      await db.taskApproval.update({
        where: { id: taskId },
        data: { status: 'APPROVED', reviewedAt: new Date() },
      });

      return reply.send({ ok: true });
    }

    if (body.action === 'reject') {
      await db.taskApproval.update({
        where: { id: taskId },
        data: { status: 'REJECTED', reviewedAt: new Date() },
      });
      return reply.send({ ok: true });
    }

    // Patch fields only
    await db.taskApproval.update({
      where: { id: taskId },
      data: {
        title: body.title,
        description: body.description,
        wsProjectId: body.wsProjectId,
        wsProjectName: body.wsProjectName,
        wsAssigneeEmail: body.wsAssigneeEmail,
        wsAssigneeName: body.wsAssigneeName,
        dateEnd: body.dateEnd,
        priority: body.priority,
      },
    });

    reply.send({ ok: true });
  });
}
