/**
 * Message Panel
 *
 * Panel for sending messages to patients with quick reply templates
 * and custom message input. Used in video annotation modal.
 */

'use client';

import React, { useState } from 'react';
import type { MessageTemplate } from '@/types/annotations';
import { Send, CheckCircle } from '@/components/icons';

interface MessagePanelProps {
  templates: MessageTemplate[];
  onSendMessage: (message: string, templateId?: string) => void;
  onSaveToNotes: (enabled: boolean) => void;
  saveToNotes: boolean;
  isSending?: boolean;
}

export function MessagePanel({
  templates,
  onSendMessage,
  onSaveToNotes,
  saveToNotes,
  isSending = false,
}: MessagePanelProps) {
  const [customMessage, setCustomMessage] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);

  const handleQuickReply = (template: MessageTemplate) => {
    setSelectedTemplate(template.id);
    onSendMessage(template.text, template.id);
  };

  const handleSendCustomMessage = () => {
    if (customMessage.trim()) {
      onSendMessage(customMessage);
      setCustomMessage('');
      setSelectedTemplate(null);
    }
  };

  // Group templates by category
  const positiveTemplates = templates.filter(t => t.category === 'positive');
  const correctionTemplates = templates.filter(t => t.category === 'correction');
  const instructionTemplates = templates.filter(t => t.category === 'instruction');

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-sr-line bg-white p-4">
      {/* Header */}
      <div>
        <h3 className="text-sm font-semibold text-sr-ink">Message to patient</h3>
        <p className="mt-0.5 text-xs text-sr-muted">
          Choose a quick reply or write a custom message
        </p>
      </div>

      {/* Quick Replies */}
      <div className="space-y-3">
        {/* Positive feedback */}
        {positiveTemplates.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-medium text-sr-muted">Positive feedback</p>
            <div className="flex flex-wrap gap-2">
              {positiveTemplates.map((template) => (
                <QuickReplyButton
                  key={template.id}
                  template={template}
                  isSelected={selectedTemplate === template.id}
                  onClick={() => handleQuickReply(template)}
                  disabled={isSending}
                />
              ))}
            </div>
          </div>
        )}

        {/* Corrections */}
        {correctionTemplates.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-medium text-sr-muted">Corrections</p>
            <div className="flex flex-wrap gap-2">
              {correctionTemplates.map((template) => (
                <QuickReplyButton
                  key={template.id}
                  template={template}
                  isSelected={selectedTemplate === template.id}
                  onClick={() => handleQuickReply(template)}
                  disabled={isSending}
                />
              ))}
            </div>
          </div>
        )}

        {/* Instructions */}
        {instructionTemplates.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-medium text-sr-muted">Instructions</p>
            <div className="flex flex-wrap gap-2">
              {instructionTemplates.map((template) => (
                <QuickReplyButton
                  key={template.id}
                  template={template}
                  isSelected={selectedTemplate === template.id}
                  onClick={() => handleQuickReply(template)}
                  disabled={isSending}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Custom Message */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-sr-muted">Custom message</p>
        <textarea
          value={customMessage}
          onChange={(e) => setCustomMessage(e.target.value)}
          placeholder="Write your custom message here..."
          className="w-full rounded-lg border border-sr-control bg-white px-3 py-2 text-sm text-sr-ink placeholder-sr-muted focus:border-sr-primary focus:outline-none focus:ring-2 focus:ring-sr-primary/20"
          rows={3}
          disabled={isSending}
        />
      </div>

      {/* Save to Notes Checkbox */}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={saveToNotes}
          onChange={(e) => onSaveToNotes(e.target.checked)}
          className="h-4 w-4 rounded border-sr-control text-sr-primary focus:ring-2 focus:ring-sr-primary/20"
          disabled={isSending}
        />
        <span className="text-sr-ink">Save to patient notes</span>
      </label>

      {/* Send Button */}
      <button
        onClick={handleSendCustomMessage}
        disabled={!customMessage.trim() || isSending}
        className="flex items-center justify-center gap-2 rounded-lg bg-sr-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sr-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSending ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"></span>
            Sending...
          </>
        ) : (
          <>
            <Send size={16} />
            Send to patient
          </>
        )}
      </button>
    </div>
  );
}

interface QuickReplyButtonProps {
  template: MessageTemplate;
  isSelected: boolean;
  onClick: () => void;
  disabled?: boolean;
}

function QuickReplyButton({ template, isSelected, onClick, disabled }: QuickReplyButtonProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-all ${
        isSelected
          ? 'bg-sr-primary text-white shadow-md'
          : 'bg-sr-shelf text-sr-ink hover:bg-sr-primary/10 hover:text-sr-primary'
      } disabled:cursor-not-allowed disabled:opacity-60`}
    >
      {template.emoji && <span>{template.emoji}</span>}
      <span>{template.text}</span>
      {isSelected && <CheckCircle size={14} />}
    </button>
  );
}
