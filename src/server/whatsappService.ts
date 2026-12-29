import type {
  ReminderAccountConfig,
  StandbySlotCode,
  WhatsAppReminderLog,
} from '../types/buddyQueue';
import { buildWaMeLink, normalizeWhatsappNumber } from '../utils/whatsapp';
import { getWibParts } from '../utils/wibTime';

export function isWhatsAppGatewayConfigured(): boolean {
  return Boolean(
    process.env.FONNTE_TOKEN?.trim() ||
      process.env.WA_GATEWAY_URL?.trim() ||
      (process.env.GAS_WEBAPP_URL?.trim() && process.env.GAS_WA_ENABLED === 'true'),
  );
}

export interface SendWhatsAppParams {
  type: 'NEXT_QUEUE' | 'OTP_LOGIN';
  sender: ReminderAccountConfig;
  recipientEmployeeId: string;
  recipientName: string;
  recipientWhatsapp: string;
  standbySlot?: StandbySlotCode;
  message: string;
}

/**
 * Dispatches a WhatsApp message using configured gateway providers:
 * 1) Fonnte API (FONNTE_TOKEN)
 * 2) Generic HTTP Webhook Gateway (WA_GATEWAY_URL + optional WA_GATEWAY_TOKEN)
 * 3) Google Apps Script SEND_WA bridge (when GAS_WEBAPP_URL + GAS_WA_ENABLED=true)
 * Otherwise records a transparent PENDING_MANUAL entry with a click-to-chat wa.me link.
 */
export async function dispatchWhatsAppReminder(
  params: SendWhatsAppParams,
): Promise<WhatsAppReminderLog> {
  const wib = getWibParts(new Date());
  const normalizedTarget = normalizeWhatsappNumber(params.recipientWhatsapp);
  const normalizedSender = normalizeWhatsappNumber(params.sender.whatsappNumber) || params.sender.whatsappNumber;
  const reminderId = `WA-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const waLink = normalizedTarget ? buildWaMeLink(normalizedTarget, params.message) : '';

  if (!normalizedTarget) {
    return {
      reminderId,
      type: params.type,
      senderStore: params.sender.storeName,
      senderWhatsapp: normalizedSender,
      recipientEmployeeId: params.recipientEmployeeId,
      recipientName: params.recipientName,
      recipientWhatsapp: '',
      standbySlot: params.standbySlot,
      message: params.message,
      status: 'SKIPPED_NO_PHONE',
      provider: 'none',
      waLink: '',
      error: 'Nomor WhatsApp SMT belum diisi di sheet SMT_MASTER kolom G.',
      createdAt: wib.isoWib,
    };
  }

  // 1. Fonnte WhatsApp Gateway
  const fonnteToken = process.env.FONNTE_TOKEN?.trim();
  if (fonnteToken) {
    try {
      const resp = await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        headers: {
          Authorization: fonnteToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          target: normalizedTarget,
          message: params.message,
          countryCode: '62',
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { status?: boolean; reason?: string };
      if (resp.ok && data.status !== false) {
        return {
          reminderId,
          type: params.type,
          senderStore: params.sender.storeName,
          senderWhatsapp: normalizedSender,
          recipientEmployeeId: params.recipientEmployeeId,
          recipientName: params.recipientName,
          recipientWhatsapp: normalizedTarget,
          standbySlot: params.standbySlot,
          message: params.message,
          status: 'SENT',
          provider: 'fonnte',
          waLink,
          createdAt: wib.isoWib,
        };
      }
      return {
        reminderId,
        type: params.type,
        senderStore: params.sender.storeName,
        senderWhatsapp: normalizedSender,
        recipientEmployeeId: params.recipientEmployeeId,
        recipientName: params.recipientName,
        recipientWhatsapp: normalizedTarget,
        standbySlot: params.standbySlot,
        message: params.message,
        status: 'FAILED',
        provider: 'fonnte',
        waLink,
        error: data.reason || `Fonnte HTTP ${resp.status}`,
        createdAt: wib.isoWib,
      };
    } catch (err) {
      return {
        reminderId,
        type: params.type,
        senderStore: params.sender.storeName,
        senderWhatsapp: normalizedSender,
        recipientEmployeeId: params.recipientEmployeeId,
        recipientName: params.recipientName,
        recipientWhatsapp: normalizedTarget,
        standbySlot: params.standbySlot,
        message: params.message,
        status: 'FAILED',
        provider: 'fonnte',
        waLink,
        error: err instanceof Error ? err.message : 'Gagal menghubungi Fonnte.',
        createdAt: wib.isoWib,
      };
    }
  }

  // 2. Generic HTTP WhatsApp Gateway Webhook
  const gatewayUrl = process.env.WA_GATEWAY_URL?.trim();
  if (gatewayUrl) {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const gatewayToken = process.env.WA_GATEWAY_TOKEN?.trim();
      if (gatewayToken) {
        headers.Authorization = `Bearer ${gatewayToken}`;
      }
      const resp = await fetch(gatewayUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          type: params.type,
          from: normalizedSender,
          senderStore: params.sender.storeName,
          to: normalizedTarget,
          target: normalizedTarget,
          message: params.message,
          recipientEmployeeId: params.recipientEmployeeId,
          recipientName: params.recipientName,
        }),
      });
      if (resp.ok) {
        return {
          reminderId,
          type: params.type,
          senderStore: params.sender.storeName,
          senderWhatsapp: normalizedSender,
          recipientEmployeeId: params.recipientEmployeeId,
          recipientName: params.recipientName,
          recipientWhatsapp: normalizedTarget,
          standbySlot: params.standbySlot,
          message: params.message,
          status: 'SENT',
          provider: 'webhook_gateway',
          waLink,
          createdAt: wib.isoWib,
        };
      }
      const errText = await resp.text().catch(() => '');
      return {
        reminderId,
        type: params.type,
        senderStore: params.sender.storeName,
        senderWhatsapp: normalizedSender,
        recipientEmployeeId: params.recipientEmployeeId,
        recipientName: params.recipientName,
        recipientWhatsapp: normalizedTarget,
        standbySlot: params.standbySlot,
        message: params.message,
        status: 'FAILED',
        provider: 'webhook_gateway',
        waLink,
        error: `Gateway HTTP ${resp.status}: ${errText.slice(0, 120)}`,
        createdAt: wib.isoWib,
      };
    } catch (err) {
      return {
        reminderId,
        type: params.type,
        senderStore: params.sender.storeName,
        senderWhatsapp: normalizedSender,
        recipientEmployeeId: params.recipientEmployeeId,
        recipientName: params.recipientName,
        recipientWhatsapp: normalizedTarget,
        standbySlot: params.standbySlot,
        message: params.message,
        status: 'FAILED',
        provider: 'webhook_gateway',
        waLink,
        error: err instanceof Error ? err.message : 'Gagal menghubungi WA Gateway.',
        createdAt: wib.isoWib,
      };
    }
  }

  // 3. Optional GAS Bridge
  const gasUrl = process.env.GAS_WEBAPP_URL?.trim();
  if (gasUrl && process.env.GAS_WA_ENABLED === 'true') {
    try {
      const resp = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SEND_WA',
          secret: process.env.GAS_SHARED_SECRET ?? '',
          type: params.type,
          from: normalizedSender,
          to: normalizedTarget,
          message: params.message,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (resp.ok && json.ok) {
        return {
          reminderId,
          type: params.type,
          senderStore: params.sender.storeName,
          senderWhatsapp: normalizedSender,
          recipientEmployeeId: params.recipientEmployeeId,
          recipientName: params.recipientName,
          recipientWhatsapp: normalizedTarget,
          standbySlot: params.standbySlot,
          message: params.message,
          status: 'SENT',
          provider: 'gas_wa_bridge',
          waLink,
          createdAt: wib.isoWib,
        };
      }
      return {
        reminderId,
        type: params.type,
        senderStore: params.sender.storeName,
        senderWhatsapp: normalizedSender,
        recipientEmployeeId: params.recipientEmployeeId,
        recipientName: params.recipientName,
        recipientWhatsapp: normalizedTarget,
        standbySlot: params.standbySlot,
        message: params.message,
        status: 'FAILED',
        provider: 'gas_wa_bridge',
        waLink,
        error: json.error || `GAS WA HTTP ${resp.status}`,
        createdAt: wib.isoWib,
      };
    } catch (err) {
      return {
        reminderId,
        type: params.type,
        senderStore: params.sender.storeName,
        senderWhatsapp: normalizedSender,
        recipientEmployeeId: params.recipientEmployeeId,
        recipientName: params.recipientName,
        recipientWhatsapp: normalizedTarget,
        standbySlot: params.standbySlot,
        message: params.message,
        status: 'FAILED',
        provider: 'gas_wa_bridge',
        waLink,
        error: err instanceof Error ? err.message : 'Gagal menghubungi GAS WA bridge.',
        createdAt: wib.isoWib,
      };
    }
  }

  // Transparent manual wa.me fallback when no automated WA gateway API key is configured
  return {
    reminderId,
    type: params.type,
    senderStore: params.sender.storeName,
    senderWhatsapp: normalizedSender,
    recipientEmployeeId: params.recipientEmployeeId,
    recipientName: params.recipientName,
    recipientWhatsapp: normalizedTarget,
    standbySlot: params.standbySlot,
    message: params.message,
    status: 'PENDING_MANUAL',
    provider: 'manual_wa_link',
    waLink,
    error: 'Gateway WA otomatis (FONNTE_TOKEN / WA_GATEWAY_URL) belum disetel — gunakan tautan wa.me atau aktifkan env gateway.',
    createdAt: wib.isoWib,
  };
}
