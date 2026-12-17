import React from 'react';
import { Image as ImageIcon, X } from 'lucide-react';
import ThumbnailStudioTool from './ThumbnailStudioTool';

interface ThumbnailModalProps {
  isOpen: boolean;
  onClose: () => void;
  clipFilename: string;
  currentTime: number;
  defaultHeadline?: string;
}

const ThumbnailModal: React.FC<ThumbnailModalProps> = ({
  isOpen,
  onClose,
  clipFilename,
  currentTime,
  defaultHeadline = '',
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[97vw] h-[94vh] overflow-hidden bg-[#0B0C10] border border-white/10 rounded-2xl shadow-2xl text-[#F4F4F6] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3 bg-[#111319]/95 backdrop-blur border-b border-white/[0.08] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#3B82F6]" />
            <h3 className="text-sm font-semibold text-white">
              ShortLoom Thumbnail Studio
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden">
          <ThumbnailStudioTool
            isDark={true}
            fullScreen={false}
            clipFilename={clipFilename}
            initialTime={currentTime}
            initialHeadline={defaultHeadline}
          />
        </div>
      </div>
    </div>
  );
};

export default ThumbnailModal;
