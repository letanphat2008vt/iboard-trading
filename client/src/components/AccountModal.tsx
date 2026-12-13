import React, { useRef, useState } from 'react';
import { Download, PlusCircle, RotateCcw, Settings, Shield, Upload, Wallet, X } from 'lucide-react';
import type { AccountSettings, AccountState } from '../types/market';
import { formatVnd } from '../utils/hose';

interface AccountModalProps {
  account: AccountState;
  isOnboarding: boolean;
  onClose: () => void;
  onSetupInitial: (capital: number, tPlusEnabled: boolean, feeRate: number) => void;
  onDeposit: (amount: number) => void;
  onUpdateSettings: (partial: Partial<AccountSettings>) => void;
  onReset: (newCapital: number) => void;
  onImportData: (jsonText: string) => { ok: boolean; error?: string };
}

const CAPITAL_PRESETS = [
  { label: '10 Triệu', value: 10_000_000 },
  { label: '50 Triệu', value: 50_000_000 },
  { label: '100 Triệu', value: 100_000_000 },
  { label: '500 Triệu', value: 500_000_000 },
  { label: '1 Tỷ', value: 1_000_000_000 },
];

export const AccountModal: React.FC<AccountModalProps> = ({
  account,
  isOnboarding,
  onClose,
  onSetupInitial,
  onDeposit,
  onUpdateSettings,
  onReset,
  onImportData,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [capitalInput, setCapitalInput] = useState<number>(account.settings.initialCapital);
  const [depositInput, setDepositInput] = useState<number>(50_000_000);
  const [tPlusEnabled, setTPlusEnabled] = useState<boolean>(account.settings.tPlusEnabled);
  const [feePct, setFeePct] = useState<number>(Number((account.settings.feeRate * 100).toFixed(3)));
  const [confirmReset, setConfirmReset] = useState(false);

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(account, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iboard-paper-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const res = onImportData(reader.result);
        if (res.ok) onClose();
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleOnboardingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cap = Math.max(1_000_000, Number(capitalInput) || 100_000_000);
    onSetupInitial(cap, tPlusEnabled, Math.max(0, feePct) / 100);
    onClose();
  };

  const handleSaveSettings = () => {
    onUpdateSettings({
      tPlusEnabled,
      feeRate: Math.max(0, feePct) / 100,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col bg-[#131926] border border-[#2c3a54] rounded-lg shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#1a2233] border-b border-[#232e42] flex items-center justify-between">
          <div className="flex items-center gap-2">
            {isOnboarding ? (
              <Wallet className="w-5 h-5 text-emerald-400" />
            ) : (
              <Settings className="w-5 h-5 text-sky-400" />
            )}
            <div>
              <h2 className="text-sm font-bold text-white">
                {isOnboarding
                  ? 'Chào mừng đến với iBoard Paper Trading (HOSE)'
                  : 'Quản lý Tài khoản ảo & Cài đặt Luật HOSE'}
              </h2>
              <p className="text-[11px] text-slate-400">
                {isOnboarding
                  ? 'Chọn số vốn ảo ban đầu và chế độ thanh toán để bắt đầu rèn luyện thực chiến'
                  : 'Nạp thêm vốn ảo, bật/tắt T+2.5, tùy chỉnh phí GD hoặc Reset tài khoản'}
              </p>
            </div>
          </div>
          {!isOnboarding && (
            <button onClick={onClose} className="text-slate-400 hover:text-white">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {isOnboarding ? (
          <form onSubmit={handleOnboardingSubmit} className="p-5 space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-200 block mb-2">
                1. Nhập số vốn ảo ban đầu (VND)
              </label>
              <div className="grid grid-cols-5 gap-1.5 mb-2.5">
                {CAPITAL_PRESETS.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setCapitalInput(p.value)}
                    className={`py-1.5 rounded text-xs font-semibold border transition-colors ${
                      capitalInput === p.value
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-[#0b0e14] border-[#232e42] text-slate-400 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1000000}
                step={1000000}
                value={capitalInput}
                onChange={(e) => setCapitalInput(Number(e.target.value))}
                className="w-full bg-[#0b0e14] border border-[#2a364d] focus:border-emerald-500 rounded px-3 py-2 font-mono font-bold text-base text-emerald-300 focus:outline-none"
              />
              <div className="text-[11px] text-slate-400 mt-1 font-mono">
                Hiển thị: <b className="text-white">{formatVnd(capitalInput)}</b>
              </div>
            </div>

            <div className="bg-[#0e131d] border border-[#232e42] rounded-md p-3 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-sky-400" />
                    <span>Chu kỳ thanh toán T+2.5 (Chuẩn HOSE)</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Cổ phiếu mua ngày T sẽ về tài khoản chiều ngày T+2 mới bán được — giúp rèn tâm lý kẹp hàng thực tế.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTPlusEnabled((v) => !v)}
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                    tPlusEnabled ? 'bg-emerald-500' : 'bg-slate-600'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      tPlusEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#1e293b]">
                <span className="text-xs text-slate-300">Phí giao dịch Mua/Bán (%)</span>
                <input
                  type="number"
                  step={0.01}
                  min={0}
                  max={1}
                  value={feePct}
                  onChange={(e) => setFeePct(Number(e.target.value))}
                  className="w-24 bg-[#0b0e14] border border-[#2a364d] rounded px-2 py-1 text-right font-mono text-xs text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider shadow-lg shadow-emerald-950/50"
            >
              Bắt đầu giao dịch thực chiến
            </button>
          </form>
        ) : (
          <div className="p-5 space-y-5 overflow-y-auto flex-1">
            {/* Deposit Virtual Cash */}
            <div className="bg-[#0e131d] border border-[#232e42] rounded-md p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <PlusCircle className="w-4 h-4 text-emerald-400" />
                <span>Nạp thêm tiền ảo vào sức mua</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  step={5000000}
                  min={1000000}
                  value={depositInput}
                  onChange={(e) => setDepositInput(Number(e.target.value))}
                  className="flex-1 bg-[#0b0e14] border border-[#2a364d] rounded px-3 py-1.5 font-mono text-sm text-emerald-300 font-bold"
                />
                <button
                  type="button"
                  onClick={() => onDeposit(depositInput)}
                  className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                >
                  Nạp tiền
                </button>
              </div>
              <div className="flex gap-1.5">
                {[10_000_000, 50_000_000, 100_000_000, 500_000_000].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setDepositInput(v)}
                    className="px-2 py-0.5 rounded bg-[#1a2233] hover:bg-[#24314a] text-[10px] font-mono text-slate-300"
                  >
                    +{(v / 1_000_000).toFixed(0)}tr
                  </button>
                ))}
              </div>
            </div>

            {/* HOSE Trading Rules Settings */}
            <div className="bg-[#0e131d] border border-[#232e42] rounded-md p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-white">Chu kỳ thanh toán T+2.5 (HOSE)</div>
                  <div className="text-[11px] text-slate-400">
                    {tPlusEnabled
                      ? 'Đang bật: Hàng mua ngày T về chiều T+2 mới được bán.'
                      : 'Đang tắt (T+0): Mua xong có thể bán ngay để test lướt sóng nhanh.'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTPlusEnabled((v) => !v)}
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                    tPlusEnabled ? 'bg-emerald-500' : 'bg-slate-600'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      tPlusEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#1e293b] text-xs">
                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Phí giao dịch (%)</label>
                  <input
                    type="number"
                    step={0.01}
                    min={0}
                    max={1}
                    value={feePct}
                    onChange={(e) => setFeePct(Number(e.target.value))}
                    className="w-full bg-[#0b0e14] border border-[#2a364d] rounded px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 text-[11px] block mb-1">Thuế TNCN khi bán (%)</label>
                  <input
                    type="number"
                    disabled
                    value={0.1}
                    className="w-full bg-[#0b0e14]/60 border border-[#232e42] rounded px-2.5 py-1.5 font-mono text-slate-400"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  className="px-4 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold"
                >
                  Lưu cài đặt
                </button>
              </div>
            </div>

            {/* Cross-Device Backup & Restore */}
            <div className="bg-[#0e131d] border border-[#232e42] rounded-md p-3.5 space-y-2">
              <div className="text-xs font-bold text-white">Đồng bộ dữ liệu sang máy khác (Sao lưu / Khôi phục)</div>
              <p className="text-[11px] text-slate-400">
                Xuất file JSON chứa số dư, danh mục cổ phiếu, sổ lệnh và nhật ký tâm lý để mang sang máy tính hoặc điện thoại khác.
              </p>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="flex-1 py-1.5 rounded bg-[#1a2233] hover:bg-[#24314a] border border-[#2f3d57] text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-sky-400" />
                  <span>Xuất file sao lưu (.json)</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 py-1.5 rounded bg-[#1a2233] hover:bg-[#24314a] border border-[#2f3d57] text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Nhập file khôi phục</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileImport}
                  className="hidden"
                />
              </div>
            </div>

            {/* Reset Account */}
            <div className="bg-rose-950/20 border border-rose-500/30 rounded-md p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                <RotateCcw className="w-4 h-4" />
                <span>Reset tài khoản về ban đầu</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step={10000000}
                  min={1000000}
                  value={capitalInput}
                  onChange={(e) => setCapitalInput(Number(e.target.value))}
                  className="flex-1 bg-[#0b0e14] border border-rose-500/40 rounded px-3 py-1.5 font-mono text-sm text-white"
                />
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="px-3.5 py-1.5 rounded bg-rose-600/30 hover:bg-rose-600/50 border border-rose-500/50 text-rose-200 text-xs font-bold"
                  >
                    Reset tài khoản
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onReset(Math.max(1_000_000, capitalInput));
                      setConfirmReset(false);
                      onClose();
                    }}
                    className="px-3.5 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                  >
                    Xác nhận xóa hết &amp; Reset!
                  </button>
                )}
              </div>
              <p className="text-[10px] text-rose-300/75">
                Thao tác này sẽ xóa danh mục hiện tại, sổ lệnh và lịch sử giao dịch để bắt đầu lại với số vốn mới.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
