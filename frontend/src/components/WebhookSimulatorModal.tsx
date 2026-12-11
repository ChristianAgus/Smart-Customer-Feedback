import React, { useState } from 'react';
import { sendSimulatedWebhook } from '../api/client';
import { FailureSimulationMode } from '../types/incident';

interface WebhookSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitted: () => Promise<void>;
  onNotify: (message: string, type: 'success' | 'error') => void;
}

const generateMessageId = () => `MSG-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

export function WebhookSimulatorModal({
  isOpen,
  onClose,
  onSubmitted,
  onNotify,
}: WebhookSimulatorModalProps) {
  const [customerName, setCustomerName] = useState('Budi Santoso');
  const [senderPhone, setSenderPhone] = useState('+6281234567890');
  const [messageText, setMessageText] = useState(
    'Aplikasi selalu force close saat saya klik tombol bayar!'
  );
  const [notionFailure, setNotionFailure] = useState<FailureSimulationMode>('none');
  const [whatsappFailure, setWhatsappFailure] = useState<FailureSimulationMode>('none');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const applyPreset = (preset: 'critical' | 'normal' | 'notion429' | 'waTimeout') => {
    if (preset === 'critical') {
      setCustomerName('Budi Santoso');
      setSenderPhone('+6281234567890');
      setMessageText('Aplikasi selalu force close saat saya klik tombol bayar!');
      setNotionFailure('none');
      setWhatsappFailure('none');
    } else if (preset === 'normal') {
      setCustomerName('Siti Rahma');
      setSenderPhone('+6281398765432');
      setMessageText('Halo, apakah ada saran fitur dark mode untuk update berikutnya? Terima kasih.');
      setNotionFailure('none');
      setWhatsappFailure('none');
    } else if (preset === 'notion429') {
      setCustomerName('Andi Wijaya');
      setSenderPhone('+6281122334455');
      setMessageText('Saldo saya terpotong double charge saat transaksi pembayaran gagal!');
      setNotionFailure('429');
      setWhatsappFailure('none');
    } else if (preset === 'waTimeout') {
      setCustomerName('Dewi Lestari');
      setSenderPhone('+6281999887766');
      setMessageText('Sistem down dan error 500, saya tidak bisa login sama sekali!');
      setNotionFailure('none');
      setWhatsappFailure('timeout');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const incident = await sendSimulatedWebhook({
        message_id: generateMessageId(),
        sender_phone: senderPhone,
        customer_name: customerName,
        message_text: messageText,
        timestamp: new Date().toISOString(),
        notionFailure,
        whatsappFailure,
      });
      await onSubmitted();
      onNotify(
        `Webhook ${incident.messageId} diproses (${incident.urgency} • ${incident.category})`,
        'success'
      );
      onClose();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengirim webhook', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sim-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="sim-modal-title">Simulate Incoming Webhook</h2>
            <p className="muted-text">
              Test end-to-end AI triage, Notion sync, WhatsApp auto-reply, and failure retries.
            </p>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="preset-bar">
          <span className="preset-label">Quick Presets:</span>
          <button type="button" className="btn-chip" onClick={() => applyPreset('critical')}>
            Critical Bug
          </button>
          <button type="button" className="btn-chip" onClick={() => applyPreset('normal')}>
            Low / Feature Request
          </button>
          <button type="button" className="btn-chip" onClick={() => applyPreset('notion429')}>
            Billing + Notion 429
          </button>
          <button type="button" className="btn-chip" onClick={() => applyPreset('waTimeout')}>
            Bug + WA Timeout
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          <div className="form-row">
            <label className="form-field">
              <span>Customer Name</span>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
              />
            </label>
            <label className="form-field">
              <span>Sender Phone</span>
              <input
                type="text"
                value={senderPhone}
                onChange={(e) => setSenderPhone(e.target.value)}
                required
              />
            </label>
          </div>

          <label className="form-field">
            <span>Message Text</span>
            <textarea
              rows={3}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              required
            />
          </label>

          <div className="form-row">
            <label className="form-field">
              <span>Simulate Notion Failure</span>
              <select
                value={notionFailure}
                onChange={(e) => setNotionFailure(e.target.value as FailureSimulationMode)}
              >
                <option value="none">None (Normal)</option>
                <option value="429">HTTP 429 (Rate Limit)</option>
                <option value="500">HTTP 500 (Server Error)</option>
                <option value="timeout">Timeout</option>
              </select>
            </label>
            <label className="form-field">
              <span>Simulate WhatsApp Failure</span>
              <select
                value={whatsappFailure}
                onChange={(e) => setWhatsappFailure(e.target.value as FailureSimulationMode)}
              >
                <option value="none">None (Normal)</option>
                <option value="429">HTTP 429 (Rate Limit)</option>
                <option value="500">HTTP 500 (Server Error)</option>
                <option value="timeout">Timeout</option>
              </select>
            </label>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Sending & Triaging...' : 'Send Webhook'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
