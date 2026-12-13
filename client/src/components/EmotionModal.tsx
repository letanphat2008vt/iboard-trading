import React, { useState } from 'react';
import { AlertTriangle, Brain, CheckCircle2, X } from 'lucide-react';
import type { EmotionTag, OrderSide, OrderType, ReasonTag, TradingPsychology } from '../types/market';
import { formatPriceBoard, formatVnd } from '../utils/hose';

export interface OrderDraft {
  symbol: string;
  side: OrderSide;
  type: OrderType;
  price: number;
  qty: number;
  estimatedValue: number;
  estimatedFee: number;
  estimatedTax: number;
}

interface EmotionModalProps {
  draft: OrderDraft;
  onCancel: () => void;
  onConfirm: (psychology: TradingPsychology) => void;
}

const EMOTIONS: { tag: EmotionTag; color: string; risky?: boolean }[] = [
  { tag: 'Bình tĩnh', color: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300' },
  { tag: 'FOMO', color: 'border-amber-500/50 bg-amber-500/15 text-amber-300', risky: true },
  { tag: 'Sợ hãi', color: 'border-sky-500/50 bg-sky-500/15 text-sky-300', risky: true },
  { tag: 'Tham lam', color: 'border-fuchsia-500/50 bg-fuchsia-500/15 text-fuchsia-300', risky: true },
  { tag: 'Cay cú muốn gỡ', color: 'border-rose-500/60 bg-rose-500/20 text-rose-300', risky: true },
  { tag: 'Tự tin quá mức', color: 'border-orange-500/50 bg-orange-500/15 text-orange-300', risky: true },
];

const REASONS: ReasonTag[] = [
  'Phân tích kỹ thuật',
  'Tin tức / Cơ bản',
  'Bắt đáy',
  'Đu đỉnh / Breakout',
  'Chốt lời theo kế hoạch',
  'Cắt lỗ kỷ luật',
  'Trung bình giá',
  'Theo dòng tiền lớn',
];

export const EmotionModal: React.FC<EmotionModalProps> = ({ draft, onCancel, onConfirm }) => {
  const [emotion, setEmotion] = useState<EmotionTag>('Bình tĩnh');
  const [reason, setReason] = useState<ReasonTag>(
    draft.side === 'BUY' ? 'Phân tích kỹ thuật' : 'Chốt lời theo kế hoạch'
  );
  const [note, setNote] = useState('');

  const selectedEmotionMeta = EMOTIONS.find((e) => e.tag === emotion);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm({ emotion, reason, note: note.trim() || undefined });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-[#131926] border border-[#2c3a54] rounded-lg shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-[#1a2233] border-b border-[#232e42] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Brain className="w-4 h-4 text-fuchsia-400" />
            <h3 className="text-sm font-bold text-white">Xác nhận lệnh &amp; Nhật ký tâm lý</h3>
          </div>
          <button onClick={onCancel} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {/* Order Summary Strip */}
          <div className="bg-[#0b0e14] border border-[#232e42] rounded-md p-3 flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                    draft.side === 'BUY' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {draft.side === 'BUY' ? 'MUA' : 'BÁN'}
                </span>
                <span className="font-mono font-bold text-base text-white">{draft.symbol}</span>
                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-sky-300">
                  {draft.type}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-mono">
                KL: <b className="text-slate-200">{draft.qty.toLocaleString('en-US')} CP</b> @{' '}
                <b className="text-slate-200">
                  {draft.type === 'LO' ? `${formatPriceBoard(draft.price)} (${formatVnd(draft.price)})` : draft.type}
                </b>
              </div>
            </div>
            <div className="text-right font-mono">
              <div className="text-[10px] text-slate-400">Giá trị dự kiến</div>
              <div className="text-sm font-bold text-white">{formatVnd(draft.estimatedValue)}</div>
              <div className="text-[10px] text-slate-400">
                Phí/Thuế: {formatVnd(draft.estimatedFee + draft.estimatedTax)}
              </div>
            </div>
          </div>

          {/* Emotion Selector */}
          <div>
            <label className="text-xs font-semibold text-slate-200 block mb-1.5">
              1. Trạng thái tâm lý của bạn lúc này?
            </label>
            <div className="flex flex-wrap gap-1.5">
              {EMOTIONS.map((item) => {
                const active = emotion === item.tag;
                return (
                  <button
                    key={item.tag}
                    type="button"
                    onClick={() => setEmotion(item.tag)}
                    className={`px-2.5 py-1.5 rounded text-xs font-medium border transition-all ${
                      active
                        ? `${item.color} ring-1 ring-white/40`
                        : 'bg-[#0e131d] border-[#232e42] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.tag}
                  </button>
                );
              })}
            </div>

            {selectedEmotionMeta?.risky && (
              <div className="mt-2 flex items-start gap-2 px-2.5 py-2 rounded bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                <span>
                  Cảnh báo tâm lý: Bạn đang ở trạng thái <b>{emotion}</b>. Hãy hít thở sâu và kiểm tra lại kế hoạch cắt lỗ/chốt lời trước khi bấm xác nhận!
                </span>
              </div>
            )}
          </div>

          {/* Reason Selector */}
          <div>
            <label className="text-xs font-semibold text-slate-200 block mb-1.5">
              2. Lý do vào lệnh (tùy chọn nhanh)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={`px-2 py-1 rounded text-[11px] border transition-colors ${
                    reason === r
                      ? 'bg-indigo-500/25 border-indigo-400 text-indigo-200 font-semibold'
                      : 'bg-[#0e131d] border-[#232e42] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {/* Short Note */}
          <div>
            <label className="text-xs font-semibold text-slate-200 block mb-1">
              3. Ghi chú ngắn (không bắt buộc)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Vượt cản MA20 kèm vol lớn, cắt lỗ nếu thủng đáy..."
              className="w-full bg-[#0b0e14] border border-[#2a364d] focus:border-emerald-500 rounded px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#232e42]">
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-2 rounded text-xs font-semibold bg-[#1a2233] hover:bg-[#232e42] text-slate-300"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              autoFocus
              className={`px-4 py-2 rounded text-xs font-bold text-white flex items-center gap-1.5 ${
                draft.side === 'BUY'
                  ? 'bg-[#16a34a] hover:bg-[#15803d]'
                  : 'bg-[#dc2626] hover:bg-[#b91c1c]'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Xác nhận {draft.side === 'BUY' ? 'MUA' : 'BÁN'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
