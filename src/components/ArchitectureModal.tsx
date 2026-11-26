import React from 'react';
import { X, GitBranch, Activity, Sparkles, CheckCircle2, Layers, ArrowRight, Database } from 'lucide-react';

interface ArchitectureModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const FLOW_STEPS = [
  { title: 'Microphone', detail: 'Web Audio thu PCM ~1,9 giây' },
  { title: 'VAD', detail: 'Cắt khoảng lặng, chuẩn hoá âm lượng' },
  { title: 'YIN F0', detail: 'Đường cao độ theo thời gian (Hz)' },
  { title: 'Đặc trưng F0', detail: 'Bán âm so với trung vị, thời lượng, ngắt tiếng' },
  { title: 'So với data train', detail: 'k mẫu giống nhất → thanh nhiều phiếu nhất' },
  { title: 'Phản hồi', detail: 'Điểm 0–100, lời khuyên, lưu tiến độ' },
];

export const ArchitectureModal: React.FC<ArchitectureModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-5xl w-full p-4 sm:p-6 shadow-2xl max-h-[92vh] flex flex-col text-slate-100 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-cyan-500 to-blue-600 text-white flex items-center justify-center shadow-md shadow-cyan-500/20">
              <GitBranch className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  VietTone AI – Sơ đồ Luồng Xử lý & Kiến trúc Hệ thống
                </h2>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-cyan-950 border border-cyan-800 text-cyan-300">
                  F0 kNN
                </span>
              </div>
              <p className="text-xs text-slate-400">
                VAD → YIN F0 → so sánh với từng mẫu trong dữ liệu luyện (k láng giềng gần nhất)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto py-4 space-y-5 pr-1">
          {/* Sơ đồ luồng */}
          <ol className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {FLOW_STEPS.map((s, i) => (
              <li
                key={s.title}
                className="relative p-3 rounded-2xl bg-slate-800/70 border border-slate-700 text-xs flex flex-col gap-1"
              >
                <span className="text-[10px] font-mono text-cyan-400">Bước {i + 1}</span>
                <span className="font-bold text-white">{s.title}</span>
                <span className="text-[11px] text-slate-300 leading-snug">{s.detail}</span>
                {i < FLOW_STEPS.length - 1 && (
                  <ArrowRight className="hidden lg:block absolute -right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-500 z-10" />
                )}
              </li>
            ))}
          </ol>

          {/* Giải thích các module */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-2xl bg-slate-800/60 border border-slate-800">
              <div className="flex items-center gap-2 text-cyan-400 font-bold mb-1.5">
                <Activity className="w-4 h-4" />
                <span>1. Tiền xử lý & F0</span>
              </div>
              <p className="text-slate-300 leading-relaxed text-[11px]">
                <code>vadPreprocessor.ts</code> cắt khoảng lặng và chuẩn hoá âm lượng. <code>pitchEstimator.ts</code> dùng
                thuật toán YIN để trích đường cao độ F0 (80–600 Hz).
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-800/60 border border-slate-800">
              <div className="flex items-center gap-2 text-amber-400 font-bold mb-1.5">
                <Layers className="w-4 h-4" />
                <span>2. Đặc trưng F0</span>
              </div>
              <p className="text-slate-300 leading-relaxed text-[11px]">
                <code>f0Features.ts</code>: hình dáng đường F0 (bán âm so với trung vị của chính lượt đọc, nên không phụ
                thuộc giọng trầm hay cao), thời lượng phần có tiếng và tỉ lệ ngắt tiếng giữa âm tiết.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-800/60 border border-slate-800">
              <div className="flex items-center gap-2 text-emerald-400 font-bold mb-1.5">
                <Sparkles className="w-4 h-4" />
                <span>3. So sánh với dữ liệu luyện</span>
              </div>
              <p className="text-slate-300 leading-relaxed text-[11px]">
                <code>f0KnnClassifier.ts</code> so lượt đọc với từng mẫu trong <code>public/models/f0-knn.json</code>, lấy k
                mẫu giống nhất; thanh xuất hiện nhiều nhất là kết quả. <code>f0Scoring.ts</code> chấm điểm 0–100.
              </p>
            </div>
          </div>

          {/* Dựng lại bộ mẫu */}
          <div className="p-3.5 rounded-2xl bg-slate-800/40 border border-slate-700 text-xs">
            <h4 className="font-bold text-slate-200 mb-1.5 flex items-center gap-1.5">
              <Database className="w-4 h-4 text-slate-400" />
              <span>Dựng lại bộ mẫu từ data train</span>
            </h4>
            <p className="text-[11px] text-slate-300">
              <code>npm run build:f0-knn -- --train ../data/train/round4</code> đọc các file .wav theo thư mục thanh, xử lý
              y như ứng dụng, chọn k bằng kiểm chứng bỏ-một-giọng và ghi lại kết quả kiểm tra trên data test.
            </p>
          </div>

          {/* Ưu điểm */}
          <div className="p-3.5 rounded-2xl bg-cyan-950/30 border border-cyan-800/60 text-xs">
            <h4 className="font-bold text-cyan-300 mb-2 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-cyan-400" />
              <span>Đặc điểm kiến trúc</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-cyan-200/90">
              {[
                'Chỉ dựa trên đường cao độ F0, không cần mô hình mạng nơ-ron',
                'Giải thích được: hiển thị các mẫu giống nhất làm căn cứ',
                'Cập nhật dữ liệu chỉ cần dựng lại bộ mẫu, không cần huấn luyện',
                'Hoạt động hoàn toàn trên trình duyệt (client-side)',
              ].map((t) => (
                <div key={t} className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
                  <span>{t}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-800 flex justify-between items-center shrink-0">
          <span className="text-[11px] text-slate-500 font-mono">Web Audio API • VAD • YIN F0 • kNN</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-medium text-xs transition-colors cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
