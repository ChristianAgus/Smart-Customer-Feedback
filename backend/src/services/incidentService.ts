import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import {
  CATEGORIES,
  Category,
  FailureSimulationMode,
  IntegrationProviderType,
  isHighPriorityUrgency,
  SimulationOptions,
  Urgency,
} from '../types/triage';
import { IncomingWebhookPayload } from '../validators/webhook';
import { analyzeMessageWithAi } from './aiTriage';
import {
  createNotionTicket,
  extractSimulationFromMessage,
  IncidentDispatchPayload,
  sendWhatsAppAutoReply,
} from './integrations';

async function executeAndRecordSync(
  incidentPayload: IncidentDispatchPayload,
  provider: IntegrationProviderType,
  simulateFailure: FailureSimulationMode = 'none'
) {
  const existing = await prisma.integrationSync.upsert({
    where: {
      incidentId_provider: {
        incidentId: incidentPayload.incidentId,
        provider,
      },
    },
    create: {
      incidentId: incidentPayload.incidentId,
      provider,
      status: 'pending',
      attempts: 0,
    },
    update: {
      status: 'pending',
    },
  });

  const dispatchResult =
    provider === 'notion'
      ? await createNotionTicket(incidentPayload, simulateFailure)
      : await sendWhatsAppAutoReply(incidentPayload, simulateFailure);

  return prisma.integrationSync.update({
    where: { id: existing.id },
    data: {
      status: dispatchResult.success ? 'success' : 'failed',
      attempts: existing.attempts + dispatchResult.attempts,
      lastError: dispatchResult.success ? null : (dispatchResult.error ?? 'Unknown error'),
      externalId: dispatchResult.success
        ? (dispatchResult.data?.externalId ?? existing.externalId)
        : existing.externalId,
      lastAttemptAt: new Date(),
    },
  });
}

export async function processIncomingWebhook(
  payload: IncomingWebhookPayload,
  headerSimulation?: SimulationOptions
) {
  // 1. Idempotency check by message_id
  const existing = await prisma.incident.findUnique({
    where: { messageId: payload.message_id },
    include: { syncs: { orderBy: { provider: 'asc' } } },
  });

  if (existing) {
    return { duplicate: true, incident: existing };
  }

  // 2. Persist raw webhook payload first so customer data is never lost
  const created = await prisma.incident.create({
    data: {
      messageId: payload.message_id,
      senderPhone: payload.sender_phone,
      customerName: payload.customer_name,
      messageText: payload.message_text,
      messageTimestamp: new Date(payload.timestamp),
      rawPayload: payload as unknown as Prisma.InputJsonValue,
    },
  });

  // 3. Run AI Triage pipeline (LLM or keyword mock, never crashes)
  const { result, provider: aiProvider } = await analyzeMessageWithAi(payload.message_text);

  const triaged = await prisma.incident.update({
    where: { id: created.id },
    data: {
      category: result.category,
      sentiment: result.sentiment,
      urgency: result.urgency,
      summary: result.summary,
      aiProvider,
    },
  });

  // 4. Trigger third-party integrations ONLY for High or Critical urgency
  if (isHighPriorityUrgency(result.urgency)) {
    const messageSimulation = extractSimulationFromMessage(payload.message_text);
    const notionFailure = headerSimulation?.notionFailure ?? messageSimulation.notionFailure ?? 'none';
    const whatsappFailure =
      headerSimulation?.whatsappFailure ?? messageSimulation.whatsappFailure ?? 'none';

    const dispatchPayload: IncidentDispatchPayload = {
      incidentId: triaged.id,
      messageId: triaged.messageId,
      customerName: triaged.customerName,
      senderPhone: triaged.senderPhone,
      messageText: triaged.messageText,
      category: result.category,
      sentiment: result.sentiment,
      urgency: result.urgency,
      summary: result.summary,
    };

    await Promise.all([
      executeAndRecordSync(dispatchPayload, 'notion', notionFailure),
      executeAndRecordSync(dispatchPayload, 'whatsapp', whatsappFailure),
    ]);
  }

  const finalIncident = await prisma.incident.findUniqueOrThrow({
    where: { id: triaged.id },
    include: { syncs: { orderBy: { provider: 'asc' } } },
  });

  return { duplicate: false, incident: finalIncident };
}

export async function getDashboardMetrics() {
  const [totalMessages, highCriticalCount, failedSyncsCount, groupedByCategory] = await Promise.all([
    prisma.incident.count(),
    prisma.incident.count({
      where: { urgency: { in: ['High', 'Critical'] } },
    }),
    prisma.integrationSync.count({
      where: { status: 'failed' },
    }),
    prisma.incident.groupBy({
      by: ['category'],
      _count: { _all: true },
    }),
  ]);

  const categoryDistribution: Record<string, number> = {};
  for (const category of CATEGORIES) {
    categoryDistribution[category] = 0;
  }
  for (const row of groupedByCategory) {
    if (row.category) {
      categoryDistribution[row.category] = row._count._all;
    }
  }

  return {
    totalMessages,
    highCriticalCount,
    failedSyncsCount,
    categoryDistribution,
  };
}

export async function listIncidents(urgency?: Urgency) {
  return prisma.incident.findMany({
    where: urgency ? { urgency } : undefined,
    include: {
      syncs: {
        orderBy: { provider: 'asc' },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getIncidentById(id: string) {
  return prisma.incident.findUnique({
    where: { id },
    include: {
      syncs: {
        orderBy: { provider: 'asc' },
      },
    },
  });
}

export async function overrideIncidentCategory(id: string, category: Category) {
  const existing = await prisma.incident.findUnique({ where: { id } });
  if (!existing) {
    return null;
  }

  return prisma.incident.update({
    where: { id },
    data: {
      category,
      isCategoryOverridden: true,
    },
    include: {
      syncs: {
        orderBy: { provider: 'asc' },
      },
    },
  });
}

export async function retryIncidentSync(
  id: string,
  provider?: IntegrationProviderType,
  headerSimulation?: SimulationOptions
) {
  const incident = await prisma.incident.findUnique({
    where: { id },
    include: { syncs: { orderBy: { provider: 'asc' } } },
  });

  if (!incident) {
    return null;
  }

  const targetProviders: IntegrationProviderType[] = provider
    ? [provider]
    : incident.syncs
        .filter((s) => s.status !== 'success')
        .map((s) => s.provider as IntegrationProviderType);

  if (targetProviders.length === 0) {
    return { incident, retriedProviders: [] as IntegrationProviderType[] };
  }

  const dispatchPayload: IncidentDispatchPayload = {
    incidentId: incident.id,
    messageId: incident.messageId,
    customerName: incident.customerName,
    senderPhone: incident.senderPhone,
    messageText: incident.messageText,
    category: incident.category ?? 'General Inquiry',
    sentiment: incident.sentiment ?? 'Neutral',
    urgency: incident.urgency ?? 'High',
    summary: incident.summary ?? incident.messageText.slice(0, 140),
  };

  await Promise.all(
    targetProviders.map((targetProvider) => {
      const sim =
        targetProvider === 'notion'
          ? (headerSimulation?.notionFailure ?? 'none')
          : (headerSimulation?.whatsappFailure ?? 'none');
      return executeAndRecordSync(dispatchPayload, targetProvider, sim);
    })
  );

  const updatedIncident = await prisma.incident.findUniqueOrThrow({
    where: { id: incident.id },
    include: { syncs: { orderBy: { provider: 'asc' } } },
  });

  return { incident: updatedIncident, retriedProviders: targetProviders };
}
