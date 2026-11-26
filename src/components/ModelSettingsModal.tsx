import React from 'react';
import { X, Check, Database, Layers, ShieldCheck, AlertTriangle, Mic2, ArrowRight, GitBranch, RefreshCw } from 'lucide-react';
import { F0KnnModel } from '../services/f0KnnClassifier';

interface ModelSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Bộ mẫu F0 đã tải (null khi đang tải hoặc lỗi) */
  model: F0KnnModel | null;
  modelError?: string;
  onReload: () => void;
  onOpenTeacherModal: () => void;
  onOpenArchitecture?: () => void;
}

interface TestResult {
  correct: number;
  total: number;
  accuracy: number;
  ci95?: [number, number];
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Thông tin bộ mẫu F0 dùng để nhận diện thanh điệu (k láng giềng gần nhất trên data train).
 */
export const ModelSettingsModal: React.FC<ModelSettingsModalProps> = ({
  isOpen,
  onClose,
  model,
  modelError,
  onReload,
  onOpenTeacherModal,
  onOpenArchitecture,
}) => {
  if (!isOpen) return null;

  const counts = model ? model.countByTone() : null;
  const validation = (model?.validation ?? {}) as {
    losoAccuracy?: number;
    speakers?: number;
    test?: Record<string, TestResult>;
  };
  const testLabels: Record<string, string> = { tts: 'Giọng máy giữ riêng', that: 'Giọng người thật' };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">Bộ mẫu nhận diện F0</h2>
              <p className="text-xs text-slate-500">So sánh đường cao độ với từng mẫu trong dữ liệu luyện</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="py-4 space-y-4 text-xs sm:text-sm text-slate-600">
          {/* Trạng thái */}
          {model ? (
            <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200/80 text-emerald-900 flex items-start gap-2.5">
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-semibold mb-0.5">Bộ mẫu đã sẵn sàng</p>
                <p className="text-emerald-800">
                  {model.samples.length} mẫu từ <code>{model.source}</code>. Mỗi lượt đọc được so với từng mẫu;
                  thanh xuất hiện nhiều nhất trong {model.k} mẫu giống nhất là kết quả.
                </p>
              </div>
            </div>
          ) : (
            <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200/80 text-amber-900 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs flex-1">
                <p className="font-semibold mb-0.5">{modelError ? 'Không tải được bộ mẫu F0' : 'Đang tải bộ mẫu F0...'}</p>
                {modelError && <p className="text-amber-800">{modelError}</p>}
              </div>
              {modelError && (
                <button
                  type="button"
                  onClick={onReload}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Thử lại
                </button>
              )}
            </div>
          )}

          {/* Số mẫu theo thanh */}
          {counts && (
            <div>
              <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs mb-2">
                <Layers className="w-4 h-4 text-slate-500" />
                <span>Số mẫu theo thanh</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {Object.entries(counts).map(([name, n]) => (
                  <div
                    key={name}
                    className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700"
                  >
                    <span className="truncate">{name}</span>
                    <span className="font-mono font-bold text-slate-900">{n}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Kết quả kiểm chứng lúc dựng bộ mẫu */}
          {model && (validation.losoAccuracy !== undefined || validation.test) && (
            <div className="border-t border-slate-100 pt-3 space-y-1.5 text-xs">
              <p className="font-bold text-slate-800">Độ chính xác đo lúc dựng bộ mẫu</p>
              {validation.losoAccuracy !== undefined && (
                <p>
                  Kiểm chứng bỏ-một-giọng trên dữ liệu luyện ({validation.speakers} giọng):{' '}
                  <strong>{pct(validation.losoAccuracy)}</strong>
                </p>
              )}
              {validation.test &&
                Object.entries(validation.test).map(([key, r]) => (
                  <p key={key}>
                    {testLabels[key] ?? key}: <strong>{r.correct}/{r.total} = {pct(r.accuracy)}</strong>
                    {r.ci95 && <span className="text-slate-400"> (KTC 95%: {pct(r.ci95[0])}–{pct(r.ci95[1])})</span>}
                  </p>
                ))}
              <p className="text-[11px] text-slate-400">Đoán bừa 6 thanh đúng khoảng 17%.</p>
            </div>
          )}

          {/* Mẫu chuẩn giáo viên */}
          <div className="p-3.5 bg-gradient-to-r from-red-50 to-amber-50 rounded-2xl border border-red-200/80">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Mic2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-xs sm:text-sm">Mẫu chuẩn đối chiếu của Giáo viên</h3>
                  <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5">
                    Dùng để vẽ biểu đồ và chấm điểm hình dáng đường F0 của từng thanh.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTeacherModal();
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shrink-0 shadow-2xs transition-colors cursor-pointer"
              >
                <span>Quản lý</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Sơ đồ kiến trúc */}
          {onOpenArchitecture && (
            <div className="p-3.5 bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-2xl border border-slate-700">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center shrink-0 mt-0.5 border border-cyan-500/30">
                    <GitBranch className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-xs sm:text-sm">Sơ đồ Luồng Xử lý & Kiến trúc Code</h3>
                    <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                      VAD tiền xử lý → YIN F0 → so sánh k mẫu giống nhất trong dữ liệu luyện.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenArchitecture();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs shrink-0 shadow-2xs transition-colors cursor-pointer"
                >
                  <span>Xem sơ đồ</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center gap-2 text-slate-600 text-xs">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Việc so sánh chạy hoàn toàn trên trình duyệt, không gửi âm thanh lên máy chủ.</span>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs sm:text-sm transition-colors cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
